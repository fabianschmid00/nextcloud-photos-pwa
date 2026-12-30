<?php
declare(strict_types=1);
namespace OCA\FotoPwa\Service;

/**
 * Turns and mirrors HEIC/AVIF pictures and MOV/MP4 videos without loss: only the display transformation in the
 * file's container changes, not the picture data. (Viewers ignore the EXIF orientation of HEIC and AVIF files.)
 *
 * Orientations are numbers as in EXIF: 1, 6, 3, 8 = 0–3 quarter turns clockwise; 2, 7, 4, 5 = the same after mirroring.
 */
class Turner {
    private const NORMAL = [1, 6, 3, 8];
    private const MIRRORED = [2, 7, 4, 5];
    /** main brands of the files that picture() understands */
    private const BRANDS = ['heic', 'heix', 'heim', 'heis', 'mif1', 'mif2', 'avif'];
    /** boxes with content that contain positions within the file, which this class does not know */
    private const UNKNOWN = ['moov', 'moof', 'mfra'];

    /** the orientation $o, afterwards mirrored left to right and then turned clockwise */
    public static function turned(int $o, int $turns, bool $flip): int {
        $k = array_search($o, self::NORMAL, true);
        $mirrored = $k === false;
        if ($mirrored) {
            $k = (int)array_search($o, self::MIRRORED, true);
        }
        if ($flip) {
            $k = (4 - $k) % 4;
            $mirrored = !$mirrored;
        }
        return ($mirrored ? self::MIRRORED : self::NORMAL)[(($k + $turns) % 4 + 4) % 4];
    }

    /** is this the start of a HEIC or AVIF file? (the name of a file can be wrong) */
    public static function isPicture(string $start): bool {
        return substr($start, 4, 4) === 'ftyp' && in_array(substr($start, 8, 4), self::BRANDS, true);
    }

    // ------------------------------------------------------------ pictures (ISO/IEC 23008-12)
    /**
     * @return array{0: string, 1: int} the new file and its orientation
     * @throws \UnexpectedValueException if the file is not understood
     */
    public function picture(string $file, int $turns, bool $flip): array {
        $meta = null;
        foreach ($this->boxes($file, 0, strlen($file)) as $b) {
            if (in_array($b['type'], self::UNKNOWN, true)) {
                throw new \UnexpectedValueException('image sequence');
            }
            if ($b['type'] === 'meta') {
                $meta ??= $b;
            }
        }
        $meta ?? throw new \UnexpectedValueException('no meta box');
        $parts = $this->children($file, $meta['body'] + 4, $meta['end']);
        [$primary, $refs, $types] = $this->items($file, $parts);
        $iprp = $parts['iprp'][0] ?? throw new \UnexpectedValueException('no properties');
        $inner = $this->boxes($file, $iprp['body'], $iprp['end']);
        $ipco = null;
        $entries = $heads = [];
        foreach ($inner as $b) {
            if ($b['type'] === 'ipco') {
                $ipco = $b;
            } elseif ($b['type'] === 'ipma') {
                $list = $this->readAssociations($file, $b);
                foreach ($entries as $e) {
                    if (array_intersect_key($e, $list)) {
                        throw new \UnexpectedValueException('properties listed twice');
                    }
                }
                $entries[] = $list;
                $heads[] = substr($file, $b['body'], 4);
            }
        }
        $ipco ?? throw new \UnexpectedValueException('no properties');
        $props = $this->boxes($file, $ipco['body'], $ipco['end']);

        $find = function (int $item) use ($entries): array {
            foreach ($entries as $e) {
                if (isset($e[$item])) {
                    return $e[$item];
                }
            }
            return [];
        };
        $now = $this->orientation($file, $props, $find($primary));
        $same = fn (int $item): bool => $this->orientation($file, $props, $find($item)) === $now;
        // the picture itself and what belongs to it: the picture for the other eye (3D), other versions of the picture
        $wanted = [$primary => true];
        $layers = []; // the picture is made from these: turned with it
        foreach ($refs as [$type, $from, $to]) {
            if ($type === 'dimg' && $from === $primary && ($types[$primary] ?? '') !== 'tmap') {
                $layers = $to;
            }
        }
        foreach ($this->groups($file, $parts) as [$type, $members]) {
            if (in_array($primary, $members, true)) {
                foreach ($members as $item) {
                    if ($type === 'ster' || ($type === 'altr' && !in_array($item, $layers, true) && $same($item))) {
                        $wanted[$item] = true;
                    }
                }
            }
        }
        // an HDR version (tone map) is a picture of its own; if its orientation differs, it is made from the turned picture
        foreach ($types as $item => $type) {
            if ($type === 'tmap' && $same($item)) {
                $wanted[$item] = true;
            }
        }
        foreach ($refs as [$type, $from, $to]) {
            if ($type === 'dimg' && ($types[$from] ?? '') === 'tmap' && isset($wanted[$from])) {
                foreach ($to as $item) { // its brightness map
                    if ($same($item)) {
                        $wanted[$item] = true;
                    }
                }
            }
        }
        // previews, depth and brightness maps of all these
        $main = $wanted;
        foreach ($refs as [$type, $from, $to]) {
            if ($type === 'thmb' && $from === $primary) { // viewers show another picture then
                throw new \UnexpectedValueException('main picture is a preview');
            }
            if (in_array($type, ['thmb', 'auxl'], true) && array_intersect_key($main, array_flip($to))) {
                $wanted[$from] = true;
            }
        }

        $added = '';
        $count = count($props);
        $known = [];
        foreach ($props as $i => $p) { // use the boxes that are there, else the file grows with each turn
            if (in_array($p['type'], ['irot', 'imir'], true)) {
                $known[substr($file, $p['start'], $p['end'] - $p['start'])] ??= $i + 1;
            }
        }
        $use = function (string $box) use (&$added, &$count, &$known): int {
            if (!isset($known[$box])) {
                $added .= $box;
                $known[$box] = ++$count;
            }
            return $known[$box];
        };
        $done = [];
        foreach ($entries as &$list) {
            foreach ($wanted as $item => $_) {
                if (!isset($list[$item])) {
                    continue;
                }
                $new = self::turned($this->orientation($file, $props, $list[$item]), $turns, $flip);
                $list[$item] = array_values(array_filter($list[$item], fn ($a) => !in_array($props[$a[0] - 1]['type'] ?? '', ['irot', 'imir'], true)));
                $k = array_search($new, self::NORMAL, true);
                // required order: first turn (counterclockwise), then mirror (1 = left to right)
                $ccw = $k === false ? (int)array_search($new, self::MIRRORED, true) : (4 - $k) % 4;
                if ($ccw) {
                    $list[$item][] = [$use(pack('Na4C', 9, 'irot', $ccw)), true];
                }
                if ($k === false) {
                    $list[$item][] = [$use(pack('Na4C', 9, 'imir', 1)), true];
                }
                $done[$item] = true;
            }
        }
        unset($list);
        if (!isset($done[$primary])) {
            throw new \UnexpectedValueException('picture without properties');
        }

        // put the changed boxes together
        $n = 0;
        $body = '';
        foreach ($inner as $b) {
            if ($b === $ipco) {
                $body .= $this->box('ipco', substr($file, $b['body'], ($props ? end($props)['end'] : $b['body']) - $b['body']) . $added);
            } elseif ($b['type'] === 'ipma') {
                $body .= $this->writeAssociations($entries[$n], $heads[$n++]);
            } else {
                $body .= substr($file, $b['start'], $b['end'] - $b['start']);
            }
        }
        $newIprp = $this->box('iprp', $body);
        $shift = strlen($newIprp) - ($iprp['end'] - $iprp['start']);
        $body = substr($file, $meta['body'], 4);
        foreach ($this->boxes($file, $meta['body'] + 4, $meta['end']) as $b) {
            $body .= match (true) {
                $b['start'] === $iprp['start'] => $newIprp,
                $b['type'] === 'iloc' => $this->moveLocations(substr($file, $b['start'], $b['end'] - $b['start']), $b['body'] - $b['start'], $meta['start'], $meta['end'], $shift, strlen($file)),
                default => substr($file, $b['start'], $b['end'] - $b['start']),
            };
        }
        $newMeta = $this->box('meta', $body);
        if (strlen($newMeta) !== $meta['end'] - $meta['start'] + $shift) {
            throw new \UnexpectedValueException('unusual box size');
        }
        return [substr($file, 0, $meta['start']) . $newMeta . substr($file, $meta['end']), self::turned($now, $turns, $flip)];
    }

    /** the orientation that an item's properties describe */
    private function orientation(string $file, array $props, array $associations): int {
        $o = 1;
        foreach ($associations as [$index]) {
            $p = $props[$index - 1] ?? null;
            if (!$p) {
                continue;
            }
            $value = $p['end'] > $p['body'] ? ord($file[$p['body']]) : 0;
            if ($p['type'] === 'irot') {
                $o = self::turned($o, -($value & 3), false);
            } elseif ($p['type'] === 'imir') {
                $o = self::turned($o, $value & 1 ? 0 : 2, true);
            } elseif ($p['type'] === 'clap' && $o !== 1) {
                throw new \UnexpectedValueException('cut after turning');
            }
        }
        return $o;
    }

    /** @return array{0: int, 1: list<array{0: string, 1: int, 2: int[]}>, 2: array<int, string>} main item, references, item types */
    private function items(string $file, array $parts): array {
        $p = $parts['pitm'][0] ?? throw new \UnexpectedValueException('no main picture');
        $primary = $this->int($file, $p['body'] + 4, ord($file[$p['body']]) ? 4 : 2);
        $refs = [];
        foreach ($parts['iref'] ?? [] as $b) {
            $size = ord($file[$b['body']]) ? 4 : 2;
            foreach ($this->boxes($file, $b['body'] + 4, $b['end']) as $r) {
                $at = $r['body'];
                $from = $this->int($file, $at, $size);
                $n = $this->int($file, $at + $size, 2);
                $to = [];
                for ($i = 0; $i < $n; $i++) {
                    $to[] = $this->int($file, $at + $size + 2 + $i * $size, $size);
                }
                $refs[] = [$r['type'], $from, $to];
            }
        }
        $types = [];
        foreach ($parts['iinf'] ?? [] as $b) {
            foreach ($this->boxes($file, $b['body'] + (ord($file[$b['body']]) ? 8 : 6), $b['end']) as $e) {
                $v = $e['type'] === 'infe' ? ord($file[$e['body']]) : 0;
                if ($v >= 2) {
                    $size = $v === 2 ? 2 : 4;
                    $types[$this->int($file, $e['body'] + 4, $size)] = substr($file, $e['body'] + 4 + $size + 2, 4);
                }
            }
        }
        return [$primary, $refs, $types];
    }

    /** @return array<int, list<array{0: int, 1: bool}>> item => [number of the property, essential] */
    private function readAssociations(string $file, array $b): array {
        $size = ord($file[$b['body']]) ? 4 : 2;
        $wide = ord($file[$b['body'] + 3]) & 1;
        $n = $this->int($file, $b['body'] + 4, 4);
        $at = $b['body'] + 8;
        $out = [];
        for ($i = 0; $i < $n; $i++) {
            $item = $this->int($file, $at, $size);
            $m = $this->int($file, $at + $size, 1);
            $at += $size + 1;
            $list = [];
            for ($j = 0; $j < $m; $j++) {
                $v = $this->int($file, $at, $wide ? 2 : 1);
                $list[] = $wide ? [$v & 0x7fff, $v > 0x7fff] : [$v & 0x7f, $v > 0x7f];
                $at += $wide ? 2 : 1;
            }
            if (isset($out[$item])) {
                throw new \UnexpectedValueException('properties listed twice');
            }
            $out[$item] = $list;
        }
        return $out;
    }

    /** @param string $head version and flags of the old box */
    private function writeAssociations(array $entries, string $head): string {
        $size = ord($head[0]) ? 4 : 2;
        $wide = (bool)(ord($head[3]) & 1);
        foreach ($entries as $list) {
            if (count($list) > 255) {
                throw new \UnexpectedValueException('too many properties');
            }
            foreach ($list as [$index]) {
                $wide = $wide || $index > 0x7f;
            }
        }
        $s = substr($head, 0, 3) . chr(ord($head[3]) | ($wide ? 1 : 0)) . pack('N', count($entries));
        foreach ($entries as $item => $list) {
            $s .= pack($size === 4 ? 'N' : 'n', $item) . chr(count($list));
            foreach ($list as [$index, $essential]) {
                $s .= $wide ? pack('n', $index | ($essential ? 0x8000 : 0)) : chr($index | ($essential ? 0x80 : 0));
            }
        }
        return $this->box('ipma', $s);
    }

    /** @return list<array{0: string, 1: int[]}> groups of items */
    private function groups(string $file, array $parts): array {
        $out = [];
        foreach ($parts['grpl'] ?? [] as $b) {
            foreach ($this->boxes($file, $b['body'], $b['end']) as $g) {
                $n = $this->int($file, $g['body'] + 8, 4);
                if ($g['body'] + 12 + $n * 4 > $g['end']) {
                    throw new \UnexpectedValueException('damaged file');
                }
                $out[] = [$g['type'], $n ? array_values(unpack('N' . $n, $file, $g['body'] + 12)) : []];
            }
        }
        return $out;
    }

    /** the picture data after the meta box moved by $shift bytes: correct the positions in the iloc box */
    private function moveLocations(string $box, int $body, int $meta, int $from, int $shift, int $fileSize): string {
        $version = ord($box[$body]);
        $a = ord($box[$body + 4]);
        $b = ord($box[$body + 5]);
        [$so, $sl, $sb, $si] = [$a >> 4, $a & 15, $b >> 4, $version ? $b & 15 : 0];
        $idSize = $version < 2 ? 2 : 4;
        $n = $this->int($box, $body + 6, $idSize);
        $at = $body + 6 + $idSize;
        $put = function (int $pos, int $size, int $value) use (&$box): void {
            if ($size < 8 && ($size === 0 || $value >> ($size * 8))) {
                throw new \UnexpectedValueException('position does not fit');
            }
            $box = substr_replace($box, substr(pack('J', $value), 8 - $size), $pos, $size);
        };
        for ($i = 0; $i < $n; $i++) {
            $at += $idSize;
            $method = 0;
            if ($version) {
                $method = $this->int($box, $at, 2) & 15;
                $at += 2;
            }
            $inFile = $method === 0; // else in another box or item
            if ($inFile && $this->int($box, $at, 2)) {
                throw new \UnexpectedValueException('data in another file');
            }
            $at += 2;
            $baseAt = $at;
            $base = $this->int($box, $at, $sb);
            $at += $sb;
            $m = $this->int($box, $at, 2);
            $at += 2;
            $moveBase = $inFile && $base >= $from;
            if ($moveBase) {
                $put($baseAt, $sb, $base + $shift);
            }
            for ($j = 0; $j < $m; $j++) {
                $at += $si;
                $offset = $this->int($box, $at, $so);
                $length = $this->int($box, $at + $so, $sl);
                if ($inFile && $base + $offset + $length > $fileSize) {
                    throw new \UnexpectedValueException('damaged file');
                }
                if ($inFile && $base + $offset < $from && ($length === 0 || $base + $offset + $length > $meta)) {
                    throw new \UnexpectedValueException('unusual position');
                }
                if ($inFile && !$moveBase && $base + $offset >= $from) {
                    $put($at, $so, $offset + $shift);
                }
                $at += $so + $sl;
            }
        }
        return $box;
    }

    // ------------------------------------------------------------ videos: the matrix in the track header
    /** @throws \UnexpectedValueException if the file is not understood */
    public function video(string $file, int $turns, bool $flip): string {
        $found = false;
        foreach ($this->children($file, 0, strlen($file))['moov'] ?? [] as $moov) {
            foreach ($this->children($file, $moov['body'], $moov['end'])['trak'] ?? [] as $trak) {
                $h = $this->children($file, $trak['body'], $trak['end'])['tkhd'][0] ?? null;
                if (!$h) {
                    continue;
                }
                $at = $h['body'] + (ord($file[$h['body']]) ? 52 : 40);
                if ($at + 44 > $h['end']) {
                    throw new \UnexpectedValueException('damaged file');
                }
                $v = array_map(fn ($x) => $x > 0x7fffffff ? $x - 0x100000000 : $x, array_values(unpack('N11', $file, $at)));
                [$a, $b, , $c, $d, , , , , $w, $hh] = $v;
                if (!$w || !$hh) {
                    continue; // sound or data
                }
                if ($flip) {
                    [$a, $c] = [-$a, -$c];
                }
                for ($i = 0; $i < (($turns % 4) + 4) % 4; $i++) {
                    [$a, $b, $c, $d] = [-$b, $a, -$d, $c];
                }
                // move the picture back to the top left corner
                $w = ($w & 0xffffffff) / 65536;
                $hh = ($hh & 0xffffffff) / 65536;
                $x = -min(0, $a * $w, $c * $hh, $a * $w + $c * $hh);
                $y = -min(0, $b * $w, $d * $hh, $b * $w + $d * $hh);
                if (max($x, $y) > 0x7fffffff) {
                    throw new \UnexpectedValueException('unusual size');
                }
                $file = substr_replace($file, pack('N8', ...array_map(fn ($n) => (int)round($n) & 0xffffffff, [$a, $b, $v[2], $c, $d, $v[5], $x, $y])), $at, 32);
                $found = true;
            }
        }
        if (!$found) {
            throw new \UnexpectedValueException('no video track');
        }
        return $file;
    }

    // ------------------------------------------------------------ boxes
    /** @return list<array{type: string, start: int, body: int, end: int}> */
    private function boxes(string $s, int $at, int $end): array {
        $out = [];
        while ($at + 8 <= $end) {
            $size = $this->int($s, $at, 4);
            $type = substr($s, $at + 4, 4);
            $head = 8;
            if ($size === 1) {
                $size = $this->int($s, $at + 8, 8);
                $head = 16;
            } elseif ($size === 0) {
                $size = $end - $at; // up to the end
            }
            if ($size < $head || $size > $end - $at) {
                throw new \UnexpectedValueException('damaged file');
            }
            $out[] = ['type' => $type, 'start' => $at, 'body' => $at + $head, 'end' => $at + $size];
            $at += $size;
        }
        return $out;
    }

    private function children(string $s, int $at, int $end): array {
        $out = [];
        foreach ($this->boxes($s, $at, $end) as $b) {
            $out[$b['type']][] = $b;
        }
        return $out;
    }

    private function box(string $type, string $body): string {
        return pack('Na4', strlen($body) + 8, $type) . $body;
    }

    private function int(string $s, int $at, int $size): int {
        if ($at + $size > strlen($s)) {
            throw new \UnexpectedValueException('damaged file');
        }
        $n = 0;
        for ($i = 0; $i < $size; $i++) {
            $n = $n << 8 | ord($s[$at + $i]);
        }
        return $n;
    }
}
