<?php
// Add to routes/web.php on the live site (below your existing routes).
// CSRF is turned off for these routes only: the app calls them, not a browser form.
// The X-Aman-Token header protects them instead.
use App\Http\Controllers\AmanAwarenessController;
use App\Http\Controllers\AmanCallController;
use App\Http\Controllers\AmanSettingsController;

Route::prefix('api/aman')
    ->withoutMiddleware([
        \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class, // Laravel 11+
        \Illuminate\Foundation\Http\Middleware\VerifyCsrfToken::class,   // Laravel 10
        \App\Http\Middleware\VerifyCsrfToken::class,                     // Laravel 10 app class
    ])
    ->group(function () {
        Route::get('health', [AmanAwarenessController::class, 'health']);
        Route::post('awareness/analyze', [AmanAwarenessController::class, 'analyze']);
        Route::post('awareness/describe', [AmanAwarenessController::class, 'describe']);
        // Conversation: questions about what the camera sees (added 25 Nov)
        Route::post('awareness/ask', [AmanAwarenessController::class, 'ask']);
        // Glasses video call (Agora tokens + call record)
        Route::post('call/start', [AmanCallController::class, 'start']);
        Route::get('call/incoming', [AmanCallController::class, 'incoming']);
        Route::post('call/join', [AmanCallController::class, 'join']);
        Route::get('call/status', [AmanCallController::class, 'status']);
        Route::post('call/end', [AmanCallController::class, 'end']);
        // Wearer settings changed from a family phone (added 30 Nov)
        Route::get('wearer/settings', [AmanSettingsController::class, 'show']);
        Route::post('wearer/settings', [AmanSettingsController::class, 'update']);
        Route::post('wearer/report', [AmanSettingsController::class, 'report']);
    });
