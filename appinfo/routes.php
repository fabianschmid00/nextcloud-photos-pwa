<?php
return ['routes' => [
    ['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
    ['name' => 'page#manifest', 'url' => '/manifest.webmanifest', 'verb' => 'GET'],
    ['name' => 'page#version', 'url' => '/version', 'verb' => 'GET'],
    ['name' => 'page#sw', 'url' => '/sw.js', 'verb' => 'GET'],
    ['name' => 'page#photosFolders', 'url' => '/api/photos-folders', 'verb' => 'GET'],
    ['name' => 'turn#turn', 'url' => '/api/turn/{fileid}', 'verb' => 'POST'],
    ['name' => 'similar#similar', 'url' => '/api/similar/{fileid}', 'verb' => 'GET'],
    ['name' => 'similar#byImage', 'url' => '/api/similar-image', 'verb' => 'POST'],
]];
