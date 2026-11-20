<?php

return [
    // Server-only operations require this value in the X-Internal-Secret header.
    'internal_secret' => env('INTERNAL_SECRET', ''),
];
