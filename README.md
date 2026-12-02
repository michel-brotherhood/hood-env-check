# Hood Env Check

O app funciona localmente, mas quebra no servidor porque faltou uma variável. Esta ferramenta confere o `.env` contra o `.env.example` antes do deploy.

Mostra os **nomes** que estão faltando, vazios ou duplicados. Não imprime valores, não carrega o arquivo em `process.env` e não faz chamadas de rede.

Node.js 22 ou superior. Sem dependências.

## Usar

```sh
git clone https://github.com/michel-brotherhood/hood-env-check.git
cd hood-env-check
node bin/hood-env-check.js --example /caminho/do/app/.env.example --env /caminho/do/app/.env
```

Para testar com os arquivos de demonstração do próprio repositório:

```sh
npm run check
```

Exemplo de pendência:

```text
Hood Env Check — 3 variáveis na referência
Faltando: DATABASE_URL
Vazias: APP_NAME
Confira as pendências antes do deploy.
```

Depois de instalar a pasta com `npm install -g .`, o comando também fica disponível como `hood-env-check`. O pacote ainda não foi publicado no npm.

## Opções

| Opção | Efeito |
|---|---|
| `--example ARQUIVO` | Referência; padrão `.env.example` |
| `--env ARQUIVO` | Arquivo a conferir; padrão `.env` |
| `--strict` | Falhar também com variáveis extras |
| `--allow-empty A,B` | Aceitar valores vazios nesses nomes, sem dispensar sua presença |
| `--json` | Relatório JSON para scripts, sem valores |
| `--help` | Ajuda |
| `--version` | Versão |

Sem `--strict`, nomes extras são apenas informados. Uma referência sem variáveis válidas é tratada como erro.

| Código de saída | Significado |
|---|---|
| `0` | Conferência concluída sem pendências |
| `1` | Variáveis faltando, vazias, duplicadas ou extras no modo estrito |
| `2` | Erro de leitura, sintaxe ou argumentos |

## Variáveis que podem ficar vazias

Se o aplicativo funciona sem SMTP configurado, declare essa exceção no comando:

```sh
hood-env-check --allow-empty SMTP_HOST,SMTP_PASSWORD
```

Os nomes ainda precisam existir na referência e no arquivo de ambiente. A opção permite somente o valor vazio: não ignora nomes ausentes, duplicatas, sintaxe inválida ou extras no modo estrito. Um nome desconhecido na lista é erro de uso, para não esconder uma configuração digitada incorretamente.

É possível repetir a opção. A saída humana informa `Vazias permitidas`; o JSON inclui `allowedEmpty`, com os nomes que de fato estavam vazios e foram permitidos. Nenhum valor aparece no relatório.

## Saída para scripts

```sh
node bin/hood-env-check.js --json --example examples/app.env.example --env examples/app.env
```

O relatório tem `schemaVersion: 1`, `ok`, `exitCode`, listas de nomes e números de linha. Erros de leitura e uso também produzem um único objeto JSON em stdout, com código de saída `2`. Nenhum valor é incluído. Os códigos de saída continuam valendo no modo JSON; uma divergência retorna `1` mesmo com um documento JSON válido.

## Antes do deploy

Inclua a conferência antes do comando que publica sua aplicação. Se houver uma pendência, a cadeia para ali:

```sh
node /caminho/hood-env-check/bin/hood-env-check.js --example .env.example --env .env.production && npm run build
```

O comando não busca variáveis cadastradas em uma VPS, painel de hospedagem ou cofre de segredos. Ele compara **dois arquivos locais**. No Dokku ou em outro ambiente com variáveis gerenciadas, não crie nem versione um dump de credenciais só para usar esta ferramenta.

## Formato aceito

- Nomes com letras, números e `_`, começando por letra ou `_`; maiúsculas e minúsculas são diferentes.
- Comentários com `#`, linhas vazias, prefixo `export`, BOM e finais de linha Unix/Windows.
- Valores simples ou entre aspas simples/duplas, inclusive multilinha.
- Aspas duplas precedidas por uma quantidade ímpar de barras invertidas não encerram o valor.

Não há execução de comandos nem expansão de `${VAR}`. Interpolação é considerada texto. Não é um parser de shell nem um validador de URLs, senhas ou conectividade com serviços.

Um valor entre aspas contendo espaço é preenchido; `""`, `''` e atribuições vazias são vazias. `0` e `false` são valores válidos. Arquivos maiores que 2 MiB e diretórios são rejeitados.

## Desenvolver

```sh
npm test
npm run pack:check
```

Os testes cobrem leitura, parser, códigos de saída e ausência de valores sensíveis nos relatórios. A CI executa a suíte em Linux e Windows, com Node 22 e 24.

Criado por Michel Brotherhood. Licença MIT.
