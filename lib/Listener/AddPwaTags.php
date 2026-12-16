<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Listener;

use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Util;

/** @template-implements IEventListener<Event> */
class AddPwaTags implements IEventListener {
    public function handle(Event $event): void {
        Util::addHeader('meta', ['name' => 'apple-mobile-web-app-capable', 'content' => 'yes']);
        Util::addHeader('meta', ['name' => 'mobile-web-app-capable', 'content' => 'yes']);
        Util::addHeader('meta', ['name' => 'apple-mobile-web-app-title', 'content' => 'Fotos']);
        Util::addHeader('meta', ['name' => 'apple-mobile-web-app-status-bar-style', 'content' => 'black-translucent']);
        // later viewport tag wins: adds viewport-fit=cover for notch/home-indicator areas
        Util::addHeader('meta', ['name' => 'viewport', 'content' => 'width=device-width, initial-scale=1.0, minimum-scale=1.0, viewport-fit=cover']);
        Util::addStyle('fotopwa', 'standalone');
        Util::addScript('fotopwa', 'pwa');
    }
}
