'use client';

import { Check, Circle } from 'lucide-react';
import { useI18n } from '@/i18n';
import { checkPasswordStrength } from '@/lib/password';
import { cn } from '@/lib/utils';

interface PasswordRequirementsProps {
  password: string;
}

export function PasswordRequirements({ password }: PasswordRequirementsProps) {
  const { t } = useI18n();
  const check = checkPasswordStrength(password);

  const items = [
    { key: 'minLength', label: t.auth.pwRuleLength, met: check.minLength },
    { key: 'uppercase', label: t.auth.pwRuleUppercase, met: check.uppercase },
    { key: 'lowercase', label: t.auth.pwRuleLowercase, met: check.lowercase },
    { key: 'number', label: t.auth.pwRuleNumber, met: check.number },
    { key: 'symbol', label: t.auth.pwRuleSymbol, met: check.symbol },
  ];

  return (
    <ul className="flex flex-col gap-1.5 rounded-lg bg-surface-container px-3.5 py-2.5 border border-outline-variant">
      {items.map((item) => (
        <li
          key={item.key}
          className={cn(
            'flex items-center gap-2 text-body-sm transition-colors duration-state-change',
            item.met ? 'text-success font-medium' : 'text-on-surface-variant'
          )}
        >
          {item.met ? (
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="w-3 h-3 shrink-0 opacity-50" aria-hidden="true" />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
