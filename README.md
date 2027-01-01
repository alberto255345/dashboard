# Dashboard — Portão

O serviço único do Cloud Run entrega o frontend React/Vite e recebe a solicitação
de abertura em um backend Node.js (sem novas dependências). O endereço secreto
do eWeLink é lido durante a execução do servidor, nunca durante o build.

## Configuração no Cloud Run

Antes de implantar esta versão no serviço existente:

1. Crie um novo webhook de cena no eWeLink e revogue o anterior, se já foi compartilhado.
2. Crie dois segredos no Secret Manager:
   - `EWELINK_WEBHOOK_URL`: URL completa do webhook eWeLink.
   - `GATE_ACCESS_CODE`: código aleatório, de 16 a 256 caracteres ASCII imprimíveis sem espaços. Use um gerenciador de senhas para gerar o código; não publique nem coloque no Git.
3. Conceda à conta de serviço de execução acesso apenas a esses dois segredos.
4. No Cloud Run, em **Contêineres > Variáveis e secrets**, referencie os dois segredos como variáveis de ambiente com os nomes acima. Remova a variável antiga `VITE_API_URL`.
5. Mantenha o domínio existente. Por padrão, é aceito apenas o origin `https://gate.agendapramim.app`. Se necessário, configure `GATE_ALLOWED_ORIGINS` com origens HTTPS autorizadas, separadas por vírgula (sem barra no final).
6. Implante a imagem produzida pelo Dockerfile. Ausência de configuração impede abertura (503).

O deploy continua no mesmo Cloud Run, escutando `PORT`. A página pode permanecer
pública, mas o comando exige o código de acesso no backend. Compartilhe o código
somente com pessoas autorizadas e troque-o quando o acesso precisar ser revogado.
O botão e o pressionamento de três segundos foram preservados; após esse tempo,
o usuário confirma a abertura com o código de acesso. O código não é persistido
pelo aplicativo.

## Segurança e limitações

- O navegador envia POST no mesmo domínio; somente o servidor invoca o webhook eWeLink.
- O servidor exige código de acesso, valida a origem, limita cinco tentativas inválidas
  por minuto por instância e aplica dez segundos de intervalo entre comandos.
- O webhook e o código nunca aparecem nos logs da aplicação. O servidor não
  devolve detalhes da resposta do fornecedor e não repete automaticamente comandos.
- Sucesso significa que o eWeLink aceitou a cena, não que o portão abriu fisicamente.
- A limitação de tentativas é global e em memória: reinícios zeram os contadores,
  várias instâncias não compartilham estado, e cinco falhas podem bloquear
  temporariamente também usuários legítimos. Mantenha uma instância no deploy.
  Para controle robusto por usuário, expiração por reserva e limitação distribuída,
  adote autenticação individual e um armazenamento compartilhado.
- Não há geofencing nem sensor de posição do portão nesta versão. A localização
  não deve ser tratada como autenticação. Não teste com o dispositivo real sem
  verificar que a área do portão está livre.
- Para acesso temporário de hóspedes, prefira códigos individuais com expiração
  em uma versão posterior. Nesta versão o código é compartilhado.

## Desenvolvimento e testes

```bash
npm ci
npm test
npm run build
npm start
```

O servidor sem segredos não aciona o portão. Os testes de integração usam
exclusivamente um transporte simulado, sem chamadas ao eWeLink.

Para desenvolvimento do frontend, o Vite encaminha /api a um backend local na
porta 8081: execute o servidor com PORT=8081 e o Vite com npm run dev.
Se estiver usando um ambiente autorizado de teste, configure a origem local
explicitamente. Não use o webhook real para desenvolvimento.

O formato esperado para sucesso do eWeLink é HTTP 2xx com JSON contendo
`error: 0`; se a API não confirmar, a interface avisa que não foi possível
confirmar o comando.
