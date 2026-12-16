<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Controller;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

/** Receives layout measurements from the home-screen app (for debugging the iPhone layout). */
class MetricsController extends Controller {
    public function __construct(IRequest $request, private LoggerInterface $logger) { parent::__construct('fotopwa', $request); }

    #[NoAdminRequired]
    public function log(): JSONResponse {
        $data = substr((string)$this->request->getParam('m', ''), 0, 4000);
        $this->logger->warning('fotopwa-metrics ' . $data, ['app' => 'fotopwa']);
        return new JSONResponse(['ok' => true]);
    }
}
