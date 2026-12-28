<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestampTz('start_at');
            $table->timestampTz('end_at');
            $table->unsignedSmallInteger('break_minutes')->default(0);
            $table->string('status', 20)->default('draft');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->softDeletesTz();
            $table->timestampsTz();

            $table->index(['shop_id', 'start_at', 'end_at']);
            $table->index(['user_id', 'start_at']);
            $table->index(['shop_id', 'status']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE shifts ADD CONSTRAINT shifts_end_after_start CHECK (end_at > start_at)');
            DB::statement('ALTER TABLE shifts ADD CONSTRAINT shifts_break_non_negative CHECK (break_minutes >= 0)');
            DB::statement("ALTER TABLE shifts ADD CONSTRAINT shifts_status_valid CHECK (status IN ('draft', 'published'))");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('shifts');
    }
};
