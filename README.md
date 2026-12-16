# Katsuya Sushi · Site + Cardápio 3D/AR

Site do restaurante, cardápio digital da mesa (QR Code) e a **Mesa 3D**: cada prato adicionado ao pedido é servido numa mesa em 3D e o pedido inteiro pode ser visto na mesa real em realidade aumentada.

## Estrutura
- `index.html` — site, cardápio da mesa e pedido (dados do restaurante e dos pratos no topo do `<script>`: `INFO`, `CATS`, `ITEMS`).
- `assets/js/mesa3d.js` — cena da mesa (three.js): mesa, jogos americanos, hashis e os pratos. Pratos com `model` usam o `.glb`; os demais usam o campo `p3d` (modelos desenhados em código: guioza, karaage, edamame, sunomono, sashimi, uramaki, temaki, yakisoba, salmao, misso, harumaki, mochi, lata, cha, saque). Um prato novo sem `p3d` aparece com uma tampa genérica.
- `assets/models/*.glb` — modelos 3D do combinado, tonkatsu e lámen.
- `assets/img/` — logo e fotos dos pratos.

## Rotas
- `/` — site.
- `/#cardapio` ou `/#mesa-7` — cardápio da mesa (o QR de cada mesa aponta para `#mesa-N`).

## Rodar localmente
Qualquer servidor estático, por exemplo `python3 -m http.server` e abra `http://localhost:8000`.

## No ar
- Site: https://katsuya-ochre.vercel.app/
- QR Codes para imprimir (mesas 1–20 e pratos em AR): https://katsuya-ochre.vercel.app/qr.html
- Prato direto na câmera: `#ar-sushi`, `#ar-tonkatsu`, `#ar-lamen`

## Realismo dos pratos
- `assets/js/realismo.js` gera em código texturas de detalhe por ingrediente (grãos de arroz, panko, fibras do peixe, alga, gordura no caldo, esmalte da louça) e aplica pelo nome do material.
- Os modelos de AR (`assets/models/*.glb` e `*.usdz`) são gerados a partir de `assets/models/src/*.glb` com:
  `NODE_MODULES=<pasta com three@0.170.0> node tools/realismo-bake.js` (usa Playwright e Python/Pillow).
- A Mesa 3D usa sombras de contato (GTAO) para dar profundidade entre pratos, comida e mesa.

## Painel admin (`/admin`)
- Login com e-mail e senha (login gerenciado do Neon). A confirmação do e-mail e a troca de senha são por **código** digitado no painel.
- Só e-mails da tabela `public.admins` podem editar (função `public.is_admin()` + RLS).
- Edita nome, preço, categoria, textos, ordem e visibilidade de cada prato; cria e exclui pratos.
- Envia a **foto**, o **vídeo de marketing** (até 100 MB, capa gerada sozinha, barra de progresso) e o **modelo 3D escaneado** (.glb).
- Editor do scan: gira, ajusta ao tamanho real (cm), corta a mesa que vem junto no scan, ajusta o brilho e publica
  GLB (Android/site), USDZ (iPhone, texturas JPEG alinhadas) e a foto do cardápio.

## Painel: abas
- **Visão geral**: faturamento, pedidos, ticket médio, visitas, conversão, AR, vídeos e reservas (com comparação ao período anterior),
  gráficos por dia e por hora, funil do clique ao pedido e ranking dos pratos. Dados da função SQL `public.metricas(dias)`.
- **Pedidos**: quadro ao vivo (novo → preparando → pronto → entregue), aviso sonoro e notificação. Pedidos da mesa (QR) e do WhatsApp.
  No topo, **Mesas chamando**: quem pediu a conta (forma de pagamento, total com ou sem serviço, divisão) ou chamou o garçom.
- **Mesas**: todas as mesas (livre, ocupada, pediu a conta, conta fechada) com consumo e tempo de cada uma.
  Ao tocar numa mesa: pedidos, conta somada, serviço, divisão, forma de pagamento, **Fechar comanda**, **Imprimir conta**
  e, depois de fechada, **Liberar mesa**. Funções `fechar_comanda(mesa, pagamento, servico, pessoas)` e `liberar_mesa(mesa)`
  (só admin); cada conta fechada fica na tabela `fechamentos` e os pedidos ganham `fechamento_id`.
  A comanda da mesa considera os pedidos das últimas 16 h ainda não fechados.
- **Reservas**: as reservas do site, para confirmar, marcar chegada ou cancelar (botão de WhatsApp quando o cliente deixa o número).
- **Cardápio**: pratos, "esgotado hoje" num toque, preço promocional, destaque, foto, vídeo, scan 3D e desempenho de cada prato.
- **Restaurante**: dados, WhatsApp, taxa de serviço, horários por dia, aviso no topo do site, número de mesas e QR Codes para imprimir.

## Comanda da mesa (cliente)
Depois de enviar um pedido pela mesa, o botão de baixo vira **Minha comanda**: o cliente vê cada pedido com o andamento
(recebido → em preparo → pronto → na mesa, atualiza sozinho), o consumo, o serviço (opcional, % em Restaurante), o total,
a divisão por pessoa e os botões **Pedir a conta** (Pix, cartão ou dinheiro) e **Chamar garçom**.
Cada celular guarda um código secreto de 32 caracteres (`localStorage` `katsuya-comanda`, vale 14 h) que vai como `sessao` do pedido.
Só quem tem o código lê a comanda: funções `minha_comanda(token)` e `pedir_conta(...)` (security definer; o total é calculado no banco).
Os chamados ficam na tabela `chamados` (só o admin lê e marca como atendido).

## Backend: Neon (projeto `katsuya`, região aws-us-east-1)
- **Postgres**: tabelas `pratos`, `admins`, `site_config`, `pedidos`, `chamados`, `reservas` e `eventos` (uso do site, para as métricas).
  O gatilho `pedido_preparar` recalcula itens e total de cada pedido a partir do cardápio (o navegador não define preço).
  Depois de criar tabelas ou colunas, atualize o cache da Data API (Console → Data API → Refresh schema cache).
- Tabelas `pratos` e `admins` desde a primeira versão. O site lê o cardápio pela **Data API** com um passe anônimo
  (`/token/anonymous` do login gerenciado); só o papel `authenticated` + admin pode escrever (RLS).
- **Object Storage**: bucket público `midia` (fotos, vídeos e modelos em `pratos/<id>/...`).
- **Function `midia`** (`neon/functions/midia/index.mjs`, sem dependências): confere o login pela Data API
  (`rpc/is_admin`) e devolve URLs pré-assinadas (SigV4) para enviar e apagar arquivos.
  Para publicar de novo: zip do `index.mjs` e `deploy_function` (ou `neon functions deploy midia --src neon/functions/midia --no-bundle`).
- **Login pelo próprio site**: `api/neon-auth.js` (função Edge da Vercel) repassa `/api/neon-auth/*` para o login do Neon.
  Assim o cookie da sessão é do domínio do site; o Safari do iPhone bloqueia cookie de outro domínio.
- Endereços em `assets/js/config.js`. O SDK do Neon (`@neon/neon-js` 0.10.2) está empacotado em `assets/js/vendor/`.
- Se o Neon não responder, o site usa o cardápio embutido no `index.html`.
