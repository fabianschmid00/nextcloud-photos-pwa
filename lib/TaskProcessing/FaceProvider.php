<?php
declare(strict_types=1);
namespace OCA\FotoPwa\TaskProcessing;

use OCA\FotoPwa\Service\LensClient;
use OCP\Files\File;
use OCP\TaskProcessing\ISynchronousProvider;

/**
 * Face detection for Recognize, done by the Lens service (InsightFace buffalo_l).
 *
 * Recognize can hand face detection to any TaskProcessing provider of its task type
 * "recognize:image:facerecognition" (Recognize setting taskprocessing.enabled = true). It then still
 * clusters the faces itself, so people, names and merges keep working in Memories as before;
 * only the detector/embedding model is better. The Lens service URL is the one Memories uses.
 */
class FaceProvider implements ISynchronousProvider {
    public const TASK_TYPE = 'recognize:image:facerecognition';

    public function __construct(
        private LensClient $lens,
    ) {
    }

    public function getId(): string { return 'fotopwa-faces'; }
    public function getName(): string { return 'Fotos: InsightFace (Lens service)'; }
    public function getTaskTypeId(): string { return self::TASK_TYPE; }
    public function getExpectedRuntime(): int { return 60; }
    public function getOptionalInputShape(): array { return []; }
    public function getOptionalOutputShape(): array { return []; }
    public function getInputShapeEnumValues(): array { return []; }
    public function getInputShapeDefaults(): array { return []; }
    public function getOptionalInputShapeEnumValues(): array { return []; }
    public function getOptionalInputShapeDefaults(): array { return []; }
    public function getOutputShapeEnumValues(): array { return []; }
    public function getOptionalOutputShapeEnumValues(): array { return []; }

    public function process(?string $userId, array $input, callable $reportProgress): array {
        if (!$this->lens->configured()) {
            throw new \RuntimeException('Lens service not configured (memories.lens.daemon_url)');
        }
        $ids = array_map(static fn ($f) => $f instanceof File ? $f->getId() : (int)$f, array_values($input['input'] ?? []));
        $out = [];
        foreach (array_chunk($ids, 50) as $n => $chunk) {
            $res = $this->lens->post('/v1/faces', [
                'json' => ['fileids' => $chunk],
                'timeout' => 1800,
            ]);
            $faces = json_decode((string)$res->getBody(), true)['faces'] ?? [];
            foreach ($chunk as $id) {
                $list = $faces[(string)$id] ?? null;
                $out[] = is_array($list) ? implode("\n", array_map(static fn ($f) => json_encode($f), $list)) : '';
            }
            $reportProgress(min(1.0, (($n + 1) * 50) / max(1, count($ids))));
        }
        return ['output' => $out];
    }
}
