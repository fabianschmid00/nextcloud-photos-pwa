<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Service;

use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use OCP\IConfig;

/**
 * Requests to the Memories Lens service at the URL Memories is configured with (memories.lens.daemon_url).
 *
 * The service can require a shared secret. Memories itself can only pass it inside that URL
 * (https://lens:<token>@host:8790, which becomes Basic auth); this client takes it from there and
 * sends it as a Bearer header to the URL without the credentials, so it never shows up in errors.
 */
class LensClient {
    public function __construct(
        private IConfig $config,
        private IClientService $clients,
    ) {
    }

    public function configured(): bool {
        return $this->config->getSystemValueString('memories.lens.daemon_url', '') !== '';
    }

    /** POST to a Lens path (e.g. "/v1/faces"); throws on network errors and HTTP errors like the Nextcloud client. */
    public function post(string $path, array $opts): IResponse {
        [$base, $token] = $this->endpoint();
        if ($token !== '') {
            $opts['headers'] = ($opts['headers'] ?? []) + ['Authorization' => 'Bearer ' . $token];
        }
        return $this->clients->newClient()->post($base . $path, $opts + [
            'nextcloud' => ['allow_local_address' => true],
        ]);
    }

    /** @return array{0: string, 1: string} base URL without credentials, token ('' if none) */
    private function endpoint(): array {
        $url = rtrim($this->config->getSystemValueString('memories.lens.daemon_url', ''), '/');
        $p = parse_url($url);
        if ($p === false || !isset($p['scheme'], $p['host'])) {
            throw new \RuntimeException('Invalid memories.lens.daemon_url');
        }
        $host = str_contains($p['host'], ':') && $p['host'][0] !== '[' ? '[' . $p['host'] . ']' : $p['host'];
        $base = $p['scheme'] . '://' . $host . (isset($p['port']) ? ':' . $p['port'] : '') . rtrim($p['path'] ?? '', '/');
        return [$base, isset($p['pass']) ? rawurldecode($p['pass']) : ''];
    }
}
