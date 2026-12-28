<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('time_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('shift_id')->nullable()->constrained('shifts')->nullOnDelete();
            $table->timestampTz('clock_in_at');
            $table->timestampTz('clock_out_at')->nullable();
            $table->unsignedSmallInteger('break_minutes')->default(0);
            $table->string('status', 20)->default('pending');
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('approved_at')->nullable();
            $table->text('notes')->nullable();
            $table->softDeletesTz();
            $table->timestampsTz();

            $table->index(['shop_id', 'clock_in_at']);
            $table->index(['user_id', 'clock_in_at']);
            $table->index(['shop_id', 'status']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE time_entries ADD CONSTRAINT time_entries_clock_out_after_in CHECK (clock_out_at IS NULL OR clock_out_at > clock_in_at)');
            DB::statement('ALTER TABLE time_entries ADD CONSTRAINT time_entries_break_non_negative CHECK (break_minutes >= 0)');
            DB::statement("ALTER TABLE time_entries ADD CONSTRAINT time_entries_status_valid CHECK (status IN ('pending', 'approved', 'rejected'))");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('time_entries');
    }
};
