<?php /** @var array $_ */ ?>
<!DOCTYPE html>
<html lang="<?php p(str_starts_with($_['lang'], 'de') ? 'de' : 'en'); ?>" data-lang="<?php p($_['lang']); ?>" data-uid="<?php p($_['uid']); ?>" data-name="<?php p($_['name']); ?>" data-token="<?php p($_['token']); ?>" data-webroot="<?php p($_['webroot']); ?>" data-v="<?php p($_['v']); ?>" data-leaflet-js="<?php p($_['leafletJs']); ?>" data-leaflet-css="<?php p($_['leafletCss']); ?>" data-nc="<?php p((string)$_['nc']); ?>" data-hls-js="<?php p($_['hlsJs']); ?>">
<head>
<meta charset="utf-8">
<title>Fotos</title>
<meta name="viewport" content="width=device-width, viewport-fit=cover, initial-scale=1, minimum-scale=1.0, maximum-scale=1, user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Fotos">
<!-- "default" (opaque) status bar: with black-translucent, iOS 27 lays a system blur over the top inset that no CSS can remove.
     iOS reads this only when the icon is added to the home screen. -->
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#0f1115">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="<?php p($_['icon']); ?>">
<?php // runs before the CSS: mark home-screen mode so the 100vh root fix applies (see css/fotos.css)
emit_script_tag('', "if(navigator.standalone||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches)document.documentElement.classList.add('sa');"); ?>
<link rel="stylesheet" href="<?php p($_['css']); ?>">
<?php emit_script_tag($_['js']); ?>
</head>
<body><div id="app"></div></body>
</html>
