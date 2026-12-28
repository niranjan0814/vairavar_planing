<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Password Reset OTP</title>
</head>
<body style="font-family: sans-serif; color: #1f2937; line-height: 1.5;">
    <h2>Password Reset Code</h2>
    <p>Use the following 6-digit code to reset your password for <strong>{{ config('app.name') }}</strong>:</p>
    <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 16px 0;">{{ $otp }}</p>
    <p>This code expires in <strong>{{ $expiresInMinutes }} minutes</strong>.</p>
    <p>If you did not request a password reset, you can safely ignore this email.</p>
    <p>Regards,<br>{{ config('app.name') }}</p>
</body>
</html>
