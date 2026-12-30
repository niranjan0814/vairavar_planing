<?php

use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BackupController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\KioskController;
use App\Http\Controllers\Api\LaborCostController;
use App\Http\Controllers\Api\PasswordResetOtpController;
use App\Http\Controllers\Api\QrTokenController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\ShiftController;
use App\Http\Controllers\Api\ShiftTemplateController;
use App\Http\Controllers\Api\ShopController;
use App\Http\Controllers\Api\TimeEntryController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

// Public routes (strictly NO self-registration /register endpoint)
Route::get('/health', function () {
    DB::select('select 1');

    return response()->json(['status' => 'ok']);
});

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::post('/forgot-password', [PasswordResetOtpController::class, 'sendOtp'])->middleware('throttle:5,1');
Route::post('/forgot-password/verify', [PasswordResetOtpController::class, 'verifyOtp'])->middleware('throttle:10,1');
Route::post('/reset-password', [PasswordResetOtpController::class, 'resetPassword'])->middleware('throttle:5,1');

// Authenticated routes (Sanctum SPA cookie + active user enforcement)
Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::patch('/me/preferences', [AuthController::class, 'updatePreferences']);
    Route::post('/me/avatar', [AuthController::class, 'updateAvatar']);
    Route::post('/change-password', [AuthController::class, 'changePassword']);

    // Users (Super Admin & Manager)
    Route::get('/users', [UserController::class, 'index'])->middleware('permission:users.view');
    Route::post('/users', [UserController::class, 'store'])->middleware('permission:users.create');
    Route::get('/users/{user}', [UserController::class, 'show'])->middleware('permission:users.view');
    Route::put('/users/{user}', [UserController::class, 'update'])->middleware('permission:users.edit');
    Route::patch('/users/{user}/status', [UserController::class, 'updateStatus'])->middleware('permission:users.status');
    Route::delete('/users/{user}', [UserController::class, 'destroy'])->middleware('permission:users.delete');

    // Shifts
    Route::get('/shifts/my', [ShiftController::class, 'myShifts'])->middleware('permission:shifts.view_own');
    Route::get('/shifts/open', [ShiftController::class, 'openShifts'])->middleware('permission:open_shifts.claim');
    Route::get('/shifts/monthly-totals', [ShiftController::class, 'monthlyTotals'])->middleware('permission:shifts.view');
    Route::post('/shifts/{shift}/claim', [ShiftController::class, 'claim'])->middleware('permission:open_shifts.claim');
    Route::get('/shifts', [ShiftController::class, 'index'])->middleware('permission:shifts.view');
    Route::post('/shifts', [ShiftController::class, 'store'])->middleware('permission:shifts.create');
    Route::post('/shifts/copy-week', [ShiftController::class, 'copyWeek'])->middleware('permission:shifts.create');
    Route::post('/shifts/publish-week', [ShiftController::class, 'publishWeek'])->middleware('permission:shifts.publish');
    Route::put('/shifts/{shift}', [ShiftController::class, 'update'])->middleware('permission:shifts.edit');
    Route::delete('/shifts/{shift}', [ShiftController::class, 'destroy'])->middleware('permission:shifts.delete');

    // Shift Templates
    Route::get('/shift-templates', [ShiftTemplateController::class, 'index'])->middleware('permission:shifts.view');
    Route::post('/shift-templates', [ShiftTemplateController::class, 'store'])->middleware('permission:shifts.create');
    Route::put('/shift-templates/{shiftTemplate}', [ShiftTemplateController::class, 'update'])->middleware('permission:shifts.edit');
    Route::delete('/shift-templates/{shiftTemplate}', [ShiftTemplateController::class, 'destroy'])->middleware('permission:shifts.delete');

    // Dynamic QR & Time Entries (Clock-in / Clock-out)
    Route::get('/dashboard/today', [DashboardController::class, 'today'])->middleware('permission:time_entries.view');
    Route::get('/kiosk/roster', [KioskController::class, 'roster'])->middleware('permission:kiosk.access');
    Route::post('/kiosk/clock', [KioskController::class, 'clock'])->middleware('permission:kiosk.access');
    Route::post('/kiosk/break', [KioskController::class, 'toggleBreak'])->middleware('permission:kiosk.access');
    Route::get('/qr/current', [QrTokenController::class, 'current'])->middleware('permission:qr.display');
    Route::post('/time-entries/clock', [TimeEntryController::class, 'clock'])->middleware('permission:time_entries.clock');
    Route::get('/time-entries/my', [TimeEntryController::class, 'myEntries'])->middleware('permission:time_entries.view_own');
    Route::get('/time-entries', [TimeEntryController::class, 'index'])->middleware('permission:time_entries.view');
    Route::post('/time-entries/bulk-approve', [TimeEntryController::class, 'bulkApprove'])->middleware('permission:time_entries.approve');
    Route::get('/time-entries/{timeEntry}/media/{type}', [TimeEntryController::class, 'media'])->middleware('permission:time_entries.view');
    Route::put('/time-entries/{timeEntry}', [TimeEntryController::class, 'update'])->middleware('permission:time_entries.edit');
    Route::patch('/time-entries/{timeEntry}/status', [TimeEntryController::class, 'updateStatus'])->middleware('permission:time_entries.approve');

    // Shops / Restaurants (Super Admin)
    Route::get('/shops', [ShopController::class, 'index'])->middleware('permission:restaurant.view');
    Route::post('/shops', [ShopController::class, 'store'])->middleware('permission:restaurant.create');
    Route::put('/shops/{shop}', [ShopController::class, 'update'])->middleware('permission:restaurant.edit');
    Route::patch('/shops/{shop}/status', [ShopController::class, 'updateStatus'])->middleware('permission:restaurant.status');
    Route::delete('/shops/{shop}', [ShopController::class, 'destroy'])->middleware('permission:restaurant.delete');

    // Dynamic Roles & Permissions (Super Admin)
    Route::get('/audit-logs', [AuditLogController::class, 'index'])->middleware('permission:audit_logs.view');
    Route::get('/reports/labor-cost', [LaborCostController::class, 'index'])->middleware('permission:reports.view');
    Route::put('/reports/labor-cost/sales', [LaborCostController::class, 'upsertSale'])->middleware('permission:reports.view');
    Route::get('/admin/backup/database', [BackupController::class, 'databaseBackup'])->middleware('permission:settings.manage');
    Route::get('/exports/{type}', [BackupController::class, 'exportCsv'])->middleware('permission:reports.export');
    Route::get('/settings', [SettingsController::class, 'show'])->middleware('permission:settings.manage');
    Route::put('/settings', [SettingsController::class, 'update'])->middleware('permission:settings.manage');
    Route::get('/permissions', [RoleController::class, 'permissions'])->middleware('permission:roles.view');
    Route::get('/roles', [RoleController::class, 'index'])->middleware('permission:roles.view');
    Route::post('/roles', [RoleController::class, 'store'])->middleware('permission:roles.create');
    Route::put('/roles/{role}', [RoleController::class, 'update'])->middleware('permission:roles.edit');
    Route::delete('/roles/{role}', [RoleController::class, 'destroy'])->middleware('permission:roles.delete');
    Route::put('/roles/{role}/permissions', [RoleController::class, 'syncPermissions'])->middleware('permission:roles.edit');
});
