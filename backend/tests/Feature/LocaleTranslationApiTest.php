<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LocaleTranslationApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_unauthenticated_login_errors_follow_x_locale_header(): void
    {
        $this->withHeader('X-Locale', 'fr')
            ->postJson('/api/login', [
                'email' => 'missing@example.com',
                'password' => 'wrong',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Adresse e-mail ou mot de passe incorrect.');

        $this->withHeader('X-Locale', 'en')
            ->postJson('/api/login', [
                'email' => 'missing@example.com',
                'password' => 'wrong',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Invalid email or password.');
    }

    public function test_authenticated_french_user_gets_french_validation_and_csv_headers(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $manager->locale = 'fr';
        $manager->save();

        // Validation error in French
        $this->actingAs($manager)
            ->postJson('/api/shift-templates', [
                'name' => 'Matin',
                'start_time' => '15:00',
                'end_time' => '11:00',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'L’heure de fin du modèle doit être après l’heure de début.');

        // CSV export headers in French
        $res = $this->actingAs($manager)
            ->get('/api/exports/time_entries?columns=date,employee,clock_in,clock_out,status')
            ->assertOk();

        $csv = $res->streamedContent();
        $this->assertStringContainsString('Employé', $csv);
        $this->assertStringContainsString('Entrée', $csv);
        $this->assertStringContainsString('Sortie', $csv);
        $this->assertStringContainsString('Statut', $csv);

        // Switch to English -> English CSV headers
        $manager->locale = 'en';
        $manager->save();

        $enCsv = $this->actingAs($manager)
            ->get('/api/exports/time_entries?columns=date,employee,clock_in,clock_out,status')
            ->assertOk()
            ->streamedContent();

        $this->assertStringContainsString('Employee', $enCsv);
        $this->assertStringContainsString('Clock In', $enCsv);
        $this->assertStringContainsString('Clock Out', $enCsv);
        $this->assertStringContainsString('Status', $enCsv);
    }
}
