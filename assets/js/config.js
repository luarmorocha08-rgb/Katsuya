/* Conexão com o Neon (projeto "katsuya": cardápio, login do painel, fotos, vídeos e modelos 3D).
   Nada aqui é segredo: o cardápio é público e qualquer alteração exige o login
   de um e-mail da tabela public.admins (regras no próprio banco). */
window.KATSUYA_CFG = {
  /* URL do banco usada pelo SDK do Neon (ele deriva o login e a Data API) */
  neonUrl: "https://ep-icy-moon-avsejqbj.c-11.us-east-1.aws.neon.tech/neondb",
  authUrl: "https://ep-icy-moon-avsejqbj.neonauth.c-11.us-east-1.aws.neon.tech/neondb/auth",
  /* Login do painel pelo próprio site (função da Vercel em api/neon-auth repassa para o Neon).
     Assim o cookie da sessão é do site e o Safari do iPhone não o bloqueia. */
  authProxy: "/api/neon-auth",
  dataApiUrl: "https://ep-icy-moon-avsejqbj.apirest.c-11.us-east-1.aws.neon.tech/neondb/rest/v1",
  /* Function que libera o envio de arquivos (só admin) e endereço público do bucket "midia" */
  midiaFn: "https://br-fragrant-moon-avl81hil-midia.compute.c-11.us-east-1.aws.neon.tech/",
  storageBase: "https://br-fragrant-moon-avl81hil.storage.c-11.us-east-1.aws.neon.tech/midia/"
};
