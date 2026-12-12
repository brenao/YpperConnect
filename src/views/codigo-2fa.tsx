import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** Os 6 números do aplicativo autenticador. Envia sozinho ao completar. */
export function CampoCodigo2fa({
  valor,
  onChange,
  onCompleto,
  desabilitado,
}: {
  valor: string;
  onChange: (v: string) => void;
  onCompleto?: (v: string) => void;
  desabilitado?: boolean;
}) {
  return (
    <InputOTP
      maxLength={6}
      value={valor}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      disabled={desabilitado}
      onChange={(v) => onChange(v.replace(/\D/g, ""))}
      onComplete={(v: string) => onCompleto?.(v)}
      containerClassName="justify-center"
    >
      <InputOTPGroup>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
