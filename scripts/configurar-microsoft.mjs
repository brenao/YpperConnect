// Liga o login com Microsoft no Supabase (provedor "azure") e confere as
// URLs de retorno. Não imprime segredos.
//
// Uso (na raiz do projeto, no zsh):
//   read -s "SB_TOKEN?Token do Supabase: "; echo
//   read -s "AZ_SECRET?Segredo do Azure: "; echo
//   SB_TOKEN=$SB_TOKEN AZ_SECRET=$AZ_SECRET node scripts/configurar-microsoft.mjs
const REF = process.env.SUPABASE_REF || "pszstkczuktzxnpoymwv";
const CLIENT_ID = process.env.AZ_CLIENT_ID || "4365de91-a11b-4505-acc0-b8dce128bbc1";
const APP = (process.env.APP_URL || "https://app.beagleone.com.br").replace(/\/$/, "");
const { SB_TOKEN, AZ_SECRET } = process.env;

if (!SB_TOKEN || !AZ_SECRET) {
  console.error("Defina SB_TOKEN (token do Supabase) e AZ_SECRET (segredo do Azure).");
  process.exit(1);
}

const api = `https://api.supabase.com/v1/projects/${REF}/config/auth`;
const headers = { Authorization: `Bearer ${SB_TOKEN}`, "Content-Type": "application/json" };

const atual = await fetch(api, { headers });
if (!atual.ok) {
  console.error(`✘ Supabase ${atual.status}: ${(await atual.text()).slice(0, 200)}`);
  if (atual.status === 401)
    console.error(
      "  Token inválido ou expirado: gere outro em supabase.com/dashboard/account/tokens.",
    );
  if (atual.status === 403)
    console.error(
      "  O token precisa de permissão de escrita em Auth (Auth config: Read and write).",
    );
  process.exit(1);
}
const cfg = await atual.json();

// Lista de retorno: mantém o que existe e garante o app.
const lista = String(cfg.uri_allow_list || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
if (!lista.includes(`${APP}/**`)) lista.push(`${APP}/**`);

const r = await fetch(api, {
  method: "PATCH",
  headers,
  body: JSON.stringify({
    external_azure_enabled: true,
    external_azure_client_id: CLIENT_ID,
    external_azure_secret: AZ_SECRET,
    external_azure_url: "",
    site_url: APP,
    uri_allow_list: lista.join(","),
  }),
});
if (!r.ok) {
  console.error(`✘ Supabase ${r.status}: ${(await r.text()).slice(0, 200)}`);
  process.exit(1);
}
const novo = await r.json();
console.log("✔ Login com Microsoft ligado no Supabase");
console.log("  provedor azure:", novo.external_azure_enabled ? "ligado" : "DESLIGADO");
console.log("  client id:     ", novo.external_azure_client_id);
console.log("  site url:      ", novo.site_url);
console.log("  redirect urls: ", novo.uri_allow_list);
