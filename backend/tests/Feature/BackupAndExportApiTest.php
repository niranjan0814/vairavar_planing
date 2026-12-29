<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BackupAndExportApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_only_super_admin_can_download_full_database_backup_without_secrets(): void
    {
        $superAdmin = User::whereHas('role', fn ($q) => $q->where('name', 'super_admin'))->firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        // Manager forbidden (403)
        $this->actingAs($manager)
            ->get('/api/admin/backup/database')
            ->assertStatus(403);

        // Super Admin downloads SQL backup cleanly
        $res = $this->actingAs($superAdmin)
            ->get('/api/admin/backup/database')
            ->assertOk();

        $sql = $res->streamedContent();

        $this->assertStringContainsString('BEGIN;', $sql);
        $this->assertStringContainsString('INSERT INTO "shops"', $sql);
        $this->assertStringContainsString('INSERT INTO "users"', $sql);
        $this->assertStringContainsString('COMMIT;', $sql);

        // Confirm secrets are excluded from INSERT columns
        $this->assertStringNotContainsString('"password"', $sql);
        $this->assertStringNotContainsString('"kiosk_pin_hash"', $sql);
        $this->assertStringNotContainsString('"remember_token"', $sql);
    }

    public function test_manager_can_export_csv_reports_and_staff_is_forbidden(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->actingAs($staff)
            ->get('/api/exports/time_entries')
            ->assertStatus(403);

        foreach (['planning', 'time_entries', 'labor_cost', 'audit_logs'] as $type) {
            $res = $this->actingAs($manager)
                ->get("/api/exports/{$type}")
                ->assertOk();

            $csv = $res->streamedContent();
            $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        }

        $this->actingAs($manager)
            ->get('/api/exports/unknown_type')
            ->assertStatus(404);
    }
}
