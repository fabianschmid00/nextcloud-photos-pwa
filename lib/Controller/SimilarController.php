<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Controller;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\Http\Client\IClientService;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;
use Psr\Log\LoggerInterface;

/**
 * Search by picture ("photos that look like this one") through the Memories Lens service.
 *
 * Memories itself only forwards text searches, so the app talks to the Lens service directly,
 * using the service URL Memories is configured with. Every hit is checked against the
 * requesting user's own files before it is returned, so nobody sees photos they cannot open.
 */
class SimilarController extends Controller {
    private const MAX_UPLOAD = 8_000_000;

    public function __construct(
        IRequest $request,
        private IUserSession $session,
        private IConfig $config,
        private IClientService $clients,
        private IRootFolder $root,
        private LoggerInterface $logger,
    ) {
        parent::__construct('fotopwa', $request);
    }

    /** Photos that look like one of the user's own photos. */
    #[NoAdminRequired]
    public function similar(int $fileid, int $limit = 200): JSONResponse {
        $folder = $this->userFolder();
        if (!$folder->getFirstNodeById($fileid) instanceof File) {
            return new JSONResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
        }
        return $this->ask('/v1/similar', ['json' => ['fileid' => $fileid, 'limit' => $this->wanted($limit)]], $folder, $limit);
    }

    /** Photos that look like an uploaded picture (sent as the request body, e.g. image/jpeg). */
    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function byImage(int $limit = 200): JSONResponse {
        $data = file_get_contents('php://input', false, null, 0, self::MAX_UPLOAD + 1);
        if ($data === false || $data === '' || strlen($data) > self::MAX_UPLOAD) {
            return new JSONResponse(['message' => 'Send one picture up to 8 MB'], Http::STATUS_BAD_REQUEST);
        }
        return $this->ask('/v1/search_image?limit=' . $this->wanted($limit), [
            'body' => $data,
            'headers' => ['Content-Type' => 'application/octet-stream'],
        ], $this->userFolder(), $limit);
    }

    /** Ask for more than needed: hits the user cannot open are dropped afterwards. */
    private function wanted(int $limit): int {
        return min(2000, max(1, $limit) * 3);
    }

    private function userFolder(): \OCP\Files\Folder {
        return $this->root->getUserFolder($this->session->getUser()->getUID());
    }

    private function ask(string $path, array $opts, \OCP\Files\Folder $folder, int $limit): JSONResponse {
        $base = rtrim((string)$this->config->getSystemValueString('memories.lens.daemon_url', ''), '/');
        if ($base === '') {
            return new JSONResponse(['message' => 'Lens service not configured'], Http::STATUS_SERVICE_UNAVAILABLE);
        }
        try {
            $res = $this->clients->newClient()->post($base . $path, $opts + [
                'timeout' => 30,
                'nextcloud' => ['allow_local_address' => true],
            ]);
            $hits = json_decode((string)$res->getBody(), true)['hits'] ?? [];
        } catch (\Throwable $e) {
            $code = method_exists($e, 'getResponse') && $e->getResponse() ? $e->getResponse()->getStatusCode() : 0;
            if ($code === 404) {
                return new JSONResponse(['message' => 'Not indexed yet'], Http::STATUS_NOT_FOUND);
            }
            if ($code === 400) {
                return new JSONResponse(['message' => 'Not a picture'], Http::STATUS_BAD_REQUEST);
            }
            $this->logger->warning('Lens request failed: ' . $e->getMessage(), ['app' => 'fotopwa']);
            return new JSONResponse(['message' => 'Lens service not reachable'], Http::STATUS_SERVICE_UNAVAILABLE);
        }
        $out = [];
        foreach ($hits as $h) {
            if ($folder->getFirstNodeById((int)$h['fileid']) instanceof File) {
                $out[] = $h;
                if (count($out) >= $limit) {
                    break;
                }
            }
        }
        return new JSONResponse($out);
    }
}
