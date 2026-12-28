<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('kiosk_pin_hash')->nullable()->after('password');
        });

        Schema::table('time_entries', function (Blueprint $table) {
            $table->timestampTz('break_started_at')->nullable()->after('break_minutes');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('kiosk_pin_hash');
        });

        Schema::table('time_entries', function (Blueprint $table) {
            $table->dropColumn('break_started_at');
        });
    }
};
