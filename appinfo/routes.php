<?php
return ['routes' => [
    ['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
    ['name' => 'page#manifest', 'url' => '/manifest.webmanifest', 'verb' => 'GET'],
    ['name' => 'page#version', 'url' => '/version', 'verb' => 'GET'],
    ['name' => 'page#sw', 'url' => '/sw.js', 'verb' => 'GET'],
    ['name' => 'metrics#log', 'url' => '/metrics', 'verb' => 'POST'],
]];
