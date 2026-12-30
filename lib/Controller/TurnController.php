<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Controller;

use OCA\FotoPwa\Service\Turner;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Turns what Memories cannot turn: HEIC and AVIF pictures, and the separate video of a live photo. */
class TurnController extends Controller {
    private const VIDEOS = ['video/quicktime', 'video/mp4'];
    private const MAX_SIZE = 150_000_000;

    public function __construct(
        IRequest $request,
        private IUserSession $session,
        private IRootFolder $root,
        private Turner $turner,
        private ILockingProvider $locks,
        private LoggerInterface $logger,
    ) {
        parent::__construct('fotopwa', $request);
    }

    /**
     * Mirror (left to right) and then turn a photo clockwise. Files that are no HEIC or AVIF inside stay as they are
     * (Memories changes their EXIF orientation), only the live video of the photo is turned.
     *
     * @param int $turns quarter turns
     * @param int $live file id of the live photo's video, 0 = none
     * @param int $time modification time for the photo (to undo a turn), 0 = now
     */
    #[NoAdminRequired]
    public function turn(int $fileid, int $turns = 0, bool $flip = false, int $live = 0, int $time = 0): JSONResponse {
        $locked = [];
        try {
            $ids = array_unique(array_filter([$fileid, $live]));
            sort($ids);
            foreach ($ids as $id) { // two photos can share a video
                $this->locks->acquireLock('fotopwa/turn/' . $id, ILockingProvider::LOCK_EXCLUSIVE);
                $locked[] = 'fotopwa/turn/' . $id;
            }
            return $this->turnFiles($fileid, $turns, $flip, $live, $time);
        } catch (LockedException) {
            return new JSONResponse(['message' => 'File in use'], Http::STATUS_LOCKED);
        } finally {
            foreach ($locked as $path) {
                $this->locks->releaseLock($path, ILockingProvider::LOCK_EXCLUSIVE);
            }
        }
    }

    private function turnFiles(int $fileid, int $turns, bool $flip, int $live, int $time): JSONResponse {
        $folder = $this->root->getUserFolder($this->session->getUser()->getUID());
        $file = $folder->getFirstNodeById($fileid);
        $video = $live ? $folder->getFirstNodeById($live) : null;
        if (!$file instanceof File || ($live && !$video instanceof File)) {
            return new JSONResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
        }
        if (!$file->isUpdateable() || ($video && !$video->isUpdateable())) {
            return new JSONResponse(['message' => 'Not allowed'], Http::STATUS_FORBIDDEN);
        }
        $picture = Turner::isPicture($this->start($file));
        $size = ($picture ? $file->getSize() : 0) + ($video?->getSize() ?? 0);
        if (($video && !in_array($video->getMimeType(), self::VIDEOS, true)) || $size > self::MAX_SIZE) {
            return new JSONResponse(['message' => 'Unsupported file'], Http::STATUS_UNPROCESSABLE_ENTITY);
        }
        $before = $file->getMTime();
        $etags = [$file->getEtag(), $video?->getEtag()];
        $orientation = null;
        $jobs = []; // file, old content, new content
        try {
            // work out everything before the first file is written
            if ($video) {
                $old = $video->getContent();
                $jobs[] = [$video, $old, $this->turner->video($old, $turns, $flip)];
            }
            if ($picture) {
                $old = $file->getContent();
                [$new, $orientation] = $this->turner->picture($old, $turns, $flip);
                $jobs[] = [$file, $old, $new];
            }
        } catch (\UnexpectedValueException $e) {
            $this->logger->info('Cannot turn file ' . $fileid . ': ' . $e->getMessage(), ['app' => 'fotopwa']);
            return new JSONResponse(['message' => $e->getMessage()], Http::STATUS_UNPROCESSABLE_ENTITY);
        }
        foreach ($jobs as [$f, , $new]) {
            $free = $f->getParent()->getFreeSpace(); // negative: not known
            if ($free >= 0 && $free < $size + 10_000_000) { // Nextcloud also keeps the old version
                return new JSONResponse(['message' => 'No space'], Http::STATUS_INSUFFICIENT_STORAGE);
            }
        }
        if ($etags !== [$this->currentEtag($file), $video ? $this->currentEtag($video) : null]) {
            return new JSONResponse(['message' => 'File changed'], Http::STATUS_CONFLICT);
        }
        $started = [];
        try {
            foreach ($jobs as [$f, $old, $new]) {
                $started[] = [$f, $old];
                $this->write($f, $new);
            }
        } catch (\Throwable $e) {
            foreach ($started as [$f, $old]) { // a failed write can leave half a file; and photo and video must fit together
                try {
                    $this->write($f, $old);
                } catch (\Throwable $x) {
                    $this->logger->error('Could not restore file ' . $f->getId() . ' after a failed turn', ['app' => 'fotopwa', 'exception' => $x]);
                }
            }
            throw $e;
        }
        // Not the old time: Nextcloud names old versions by the time of the file, so the next turn would replace the
        // version with the original. Not the current second either: the app now lets Memories write the EXIF
        // orientation, and Memories only reads files again whose time has changed.
        if ($picture) {
            $file->touch($time > 0 ? $time : time() - 2);
        }
        return new JSONResponse(['orientation' => $orientation, 'time' => $before, 'changed' => $jobs !== []]);
    }

    private function start(File $file): string {
        $h = $file->fopen('rb');
        if (!$h) {
            throw new \RuntimeException('Cannot read the file');
        }
        $s = (string)fread($h, 12);
        fclose($h);
        return $s;
    }

    /** from the database, not from the object */
    private function currentEtag(File $file): ?string {
        $e = $file->getStorage()->getCache()->get($file->getInternalPath());
        return $e ? $e->getEtag() : null;
    }

    private function write(File $file, string $content): void {
        $file->putContent($content);
        if ($file->getStorage()->filesize($file->getInternalPath()) !== strlen($content)) {
            throw new \RuntimeException('File was not written completely');
        }
    }
}
