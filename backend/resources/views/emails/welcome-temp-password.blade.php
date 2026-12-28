<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Welcome to {{ config('app.name') }}</title>
</head>
<body style="font-family: sans-serif; color: #1f2937; line-height: 1.5;">
    <h2>Hello {{ $user->name }},</h2>
    <p>An account has been created for you on <strong>{{ config('app.name') }}</strong> as <strong>{{ $roleLabel }}</strong>.</p>
    <p>Use the credentials below to sign in:</p>
    <ul>
        <li><strong>Email:</strong> {{ $user->email }}</li>
        <li><strong>Temporary Password:</strong> <code>{{ $temporaryPassword }}</code></li>
    </ul>
    <p>After logging in, you will be prompted to change your temporary password. You may change it immediately or skip and update it later.</p>
    <p>Regards,<br>{{ config('app.name') }}</p>
</body>
</html>
