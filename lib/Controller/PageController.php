<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Controller;

use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\Config\IUserConfig;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\Util;

/** "Fotos": standalone mobile photo app on top of the Memories API. */
class PageController extends Controller {
    public function __construct(
        IRequest $request,
        private IUserSession $session,
        private IURLGenerator $url,
        private IAppManager $apps,
    ) {
        parent::__construct('fotopwa', $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(): TemplateResponse {
        $user = $this->session->getUser();
        if (!$this->apps->isEnabledForUser('memories', $user)) {
            // the app is only a front end for Memories: explain instead of showing a broken page
            return new TemplateResponse('fotopwa', 'nomemories', ['memories' => 'https://apps.nextcloud.com/apps/memories'], TemplateResponse::RENDER_AS_GUEST);
        }
        $v = $this->apps->getAppVersion('fotopwa');
        $res = new TemplateResponse('fotopwa', 'app', [
            'uid' => $user->getUID(),
            'name' => $user->getDisplayName(),
            'token' => Util::callRegister(),
            'v' => $v,
            'webroot' => $this->url->getWebroot(),
            'css' => $this->url->linkTo('fotopwa', 'css/fotos.css') . '?v=' . $v,
            'js' => $this->url->linkTo('fotopwa', 'js/fotos.js') . '?v=' . $v,
            'icon' => $this->url->linkTo('fotopwa', 'img/icon-180.png') . '?v=' . $v,
            'leafletJs' => $this->url->linkTo('fotopwa', 'js/vendor/leaflet.js') . '?v=' . $v,
            'leafletCss' => $this->url->linkTo('fotopwa', 'css/vendor/leaflet.css') . '?v=' . $v,
            'hlsJs' => $this->url->linkTo('fotopwa', 'js/vendor/hls.light.min.js') . '?v=' . $v,
            'nc' => \OCP\Server::get(\OCP\ServerVersion::class)->getMajorVersion(),
            'lang' => \OCP\Server::get(\OCP\L10N\IFactory::class)->getUserLanguage($user),
        ], TemplateResponse::RENDER_AS_BLANK);
        try {
            // Memories knows the map tile servers and the place search that the admin has set up
            $csp = \OCP\Server::get(\OCA\Memories\Settings\SystemConfig::class)->getCSP();
        } catch (\Throwable) {
            $csp = new ContentSecurityPolicy();
            $csp->addAllowedImageDomain('https://tile.openstreetmap.org');
            $csp->addAllowedConnectDomain('https://nominatim.openstreetmap.org');
        }
        $csp->addAllowedImageDomain('blob:');
        $csp->addAllowedImageDomain('data:');
        $csp->addAllowedMediaDomain('blob:');
        $csp->addAllowedMediaDomain("'self'");
        $csp->addAllowedWorkerSrcDomain("'self'");
        $res->setContentSecurityPolicy($csp);
        return $res;
    }

    /** the folders in which Nextcloud Photos looks for photos that match an album's filters (Photos itself only offers a way to write them) */
    #[NoAdminRequired]
    public function photosFolders(): JSONResponse {
        $raw = \OCP\Server::get(IUserConfig::class)->getValueString($this->session->getUser()->getUID(), 'photos', 'photosSourceFolders', '["/Photos"]');
        $folders = json_decode($raw, true);
        return new JSONResponse(['folders' => is_array($folders) ? array_values(array_filter($folders, 'is_string')) : ['/Photos']]);
    }

    #[PublicPage]
    #[NoCSRFRequired]
    public function manifest(): JSONResponse {
        $base = $this->url->linkToRoute('fotopwa.page.index');
        $icon = fn (int $s) => ['src' => $this->url->linkTo('fotopwa', "img/icon-$s.png"), 'sizes' => "{$s}x{$s}", 'type' => 'image/png', 'purpose' => 'any'];
        $res = new JSONResponse([
            'id' => $base,
            'name' => 'Fotos',
            'short_name' => 'Fotos',
            'start_url' => $base,
            'scope' => $this->url->getWebroot() . '/',
            'display' => 'standalone',
            'orientation' => 'any',
            'background_color' => '#0f1115',
            'theme_color' => '#0f1115',
            'icons' => [$icon(192), $icon(512)],
        ]);
        $res->addHeader('Content-Type', 'application/manifest+json');
        return $res;
    }

    /** lets an open app notice updates and reload itself */
    #[PublicPage]
    #[NoCSRFRequired]
    public function version(): JSONResponse {
        $r = new JSONResponse(['v' => $this->apps->getAppVersion('fotopwa')]);
        $r->addHeader('Cache-Control', 'no-store');
        return $r;
    }

    #[PublicPage]
    #[NoCSRFRequired]
    public function sw(): DataDisplayResponse {
        $js = (string) file_get_contents(__DIR__ . '/../../js/sw.js');
        $res = new DataDisplayResponse($js, 200, ['Content-Type' => 'application/javascript; charset=utf-8']);
        $res->addHeader('Cache-Control', 'no-cache');
        $res->setContentSecurityPolicy(new ContentSecurityPolicy()); // connect-src 'self' for fetch() in the worker
        return $res;
    }
}
