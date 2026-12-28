<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('time_entries', function (Blueprint $table) {
            $table->string('clock_in_photo_path')->nullable()->after('notes');
            $table->string('clock_out_photo_path')->nullable()->after('clock_in_photo_path');
            $table->string('clock_out_signature_path')->nullable()->after('clock_out_photo_path');
            $table->string('clock_method', 20)->default('qr')->after('clock_out_signature_path');
            $table->boolean('auto_closed')->default(false)->after('clock_method');
        });
    }

    public function down(): void
    {
        Schema::table('time_entries', function (Blueprint $table) {
            $table->dropColumn([
                'clock_in_photo_path',
                'clock_out_photo_path',
                'clock_out_signature_path',
                'clock_method',
                'auto_closed',
            ]);
        });
    }
};
