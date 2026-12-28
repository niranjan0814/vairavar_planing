export interface PasswordCheckResult {
  minLength: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  symbol: boolean;
  isStrong: boolean;
}

export function checkPasswordStrength(password: string): PasswordCheckResult {
  const minLength = password.length >= 8;
  const uppercase = /[A-Z]/.test(password);
  const lowercase = /[a-z]/.test(password);
  const number = /\d/.test(password);
  const symbol = /[^A-Za-z0-9]/.test(password);

  return {
    minLength,
    uppercase,
    lowercase,
    number,
    symbol,
    isStrong: minLength && uppercase && lowercase && number && symbol,
  };
}
