"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "/";
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) {
      setStatus("error");
      setMessage(
        /rate limit/i.test(error.message)
          ? "Trop de demandes de lien pour le moment. Réessaie dans quelques minutes."
          : "Impossible d'envoyer le lien. Vérifie ton adresse et réessaie.",
      );
    } else {
      setStatus("sent");
    }
  }

  if (status === "sent") {
    return (
      <p className="rounded-xl bg-green-50 p-4 text-center text-green-800">
        C&apos;est envoyé ! Ouvre le lien reçu à <strong>{email}</strong> pour te connecter.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <label className="text-sm font-medium" htmlFor="email">Ton adresse e-mail</label>
      <input
        id="email"
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="toi@exemple.fr"
        className="rounded-xl border border-stone-300 px-4 py-3"
      />
      <button
        disabled={status === "sending"}
        className="rounded-xl bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50"
      >
        {status === "sending" ? "Envoi…" : "Recevoir un lien de connexion"}
      </button>
      {status === "error" && <p className="text-sm text-red-600">{message}</p>}
    </form>
  );
}
