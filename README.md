# Dashboard — Portão

O serviço único do Cloud Run entrega o frontend React/Vite e recebe a solicitação
de abertura em um backend Node.js (sem novas dependências). O endereço secreto
do eWeLink é lido durante a execução do servidor, nunca durante o build.

## Configuração no Cloud Run

Antes de implantar esta versão no serviço existente:

1. Crie um novo webhook de cena no eWeLink e revogue o anterior, se já foi compartilhado.
2. Crie o segredo `EWELINK_WEBHOOK_URL` no Secret Manager com a URL completa.
3. Conceda à conta de serviço de execução acesso a esse segredo.
4. No Cloud Run, em **Contêineres > Variáveis e secrets**, referencie o segredo como
   variável de ambiente `EWELINK_WEBHOOK_URL`. Remova a variável antiga `VITE_API_URL`.
5. Mantenha o domínio existente. Por padrão, a origem permitida no navegador é
   `https://gate.agendapramim.app`. Para adicionar outras, configure
   `GATE_ALLOWED_ORIGINS` com origens HTTPS separadas por vírgula, sem barra final.
6. Implante a imagem produzida pelo Dockerfile. Sem um webhook válido, a API retorna 503.

O deploy continua no mesmo Cloud Run, escutando `PORT`. O botão **Abrir Portão**
envia o comando depois de ser pressionado por três segundos.

## Acesso público e limites

- Qualquer pessoa com acesso ao site pode solicitar a abertura. A validação de
  origem limita solicitações feitas por páginas de outros domínios no navegador,
  mas a API não autentica usuários. O pressionamento é um controle da interface.
- O servidor aceita um comando por vez e espera dez segundos após cada tentativa.
  Esse intervalo é mantido em memória por instância e é zerado em reinícios.
- A URL do webhook fica no servidor. O backend omite a resposta bruta do eWeLink
  e não repete comandos automaticamente.
- A confirmação indica que o eWeLink aceitou o comando. A posição física do portão
  não é verificada.

## Desenvolvimento e testes

```bash
npm ci
npm test
npm run build
npm start
```

O servidor sem webhook não aciona o portão. Os testes de integração usam
exclusivamente um transporte simulado, sem chamadas ao eWeLink.

Para desenvolvimento do frontend, o Vite encaminha /api a um backend local na
porta 8081: execute o servidor com PORT=8081 e o Vite com npm run dev.
Se estiver usando um ambiente autorizado de teste, configure a origem local
explicitamente. Não use o webhook real para desenvolvimento.

O formato esperado para sucesso do eWeLink é HTTP 2xx com JSON contendo
`error: 0`; se a API não confirmar, a interface avisa que não foi possível
confirmar o comando.
