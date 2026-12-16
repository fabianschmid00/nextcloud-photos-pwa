<?php
declare(strict_types=1);
namespace OCA\FotoPwa\AppInfo;

use OCA\FotoPwa\Listener\AddPwaTags;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\AppFramework\Http\Events\BeforeLoginTemplateRenderedEvent;
use OCP\AppFramework\Http\Events\BeforeTemplateRenderedEvent;

class Application extends App implements IBootstrap {
    public function __construct() { parent::__construct('fotopwa'); }
    public function register(IRegistrationContext $context): void {
        $context->registerEventListener(BeforeTemplateRenderedEvent::class, AddPwaTags::class);
        $context->registerEventListener(BeforeLoginTemplateRenderedEvent::class, AddPwaTags::class);
    }
    public function boot(IBootContext $context): void {}
}
