# The Last Teacher — site oficial

[Abrir site](https://the-last-teacher.vercel.app) · [Baixar launcher para Windows](https://github.com/Caetas123/launcher-the-last-teacher/releases/latest/download/TheLastTeacher-Setup-win-x64.exe) · [Repositório do jogo](https://github.com/Caetas123/game-the-last-teacher) · [Repositório do launcher](https://github.com/Caetas123/launcher-the-last-teacher)

## Português (Brasil)

O site apresenta o jogo, oferece o instalador oficial e reúne as notas do jogo, do launcher e do próprio site. A primeira visita usa o país informado pela Vercel. Brasil e Portugal recebem português do Brasil. As demais regiões recebem inglês. O seletor salva a preferência.

- [Histórico do jogo](https://the-last-teacher.vercel.app/pt-br/changelog?product=game), [do launcher](https://the-last-teacher.vercel.app/pt-br/changelog?product=launcher) e [do site](https://the-last-teacher.vercel.app/pt-br/changelog?product=site). O jogo e o launcher leem as releases públicas dos respectivos repositórios, com cache de 15 minutos e uma cópia de recuperação versionada. O painel publica notas do site em português e inglês diretamente.
- [Suporte](https://the-last-teacher.vercel.app/pt-br/support). Aceita bugs e sugestões sobre os três produtos, anexos privados e contato opcional por e-mail, Discord, Telegram ou WhatsApp. Cada relato recebe um protocolo.
- [Área da equipe](https://the-last-teacher.vercel.app/pt-br/admin). A equipe pode filtrar relatos, ver detalhes, baixar arquivos, mudar a situação, excluir registros e publicar notas bilíngues do site.
- Mudanças passam primeiro por PR para `Developer`. Abra o PR para `main` quando a validação passar. Use branches com nomes descritivos e apague as temporárias após o merge.

## English

The official website presents the game, links to the Windows installer and collects patch notes for the game, launcher and website. Brazil and Portugal get Brazilian Portuguese on the first visit. Elsewhere the default is English. The language selector stores the visitor's preference.

- [Game](https://the-last-teacher.vercel.app/en/changelog?product=game), [launcher](https://the-last-teacher.vercel.app/en/changelog?product=launcher) and [website](https://the-last-teacher.vercel.app/en/changelog?product=site) patch notes. The game and launcher read their respective public GitHub releases with a 15-minute cache and a checked-in recovery snapshot. Website patch notes are published directly by the team in both languages.
- [Support](https://the-last-teacher.vercel.app/en/support) accepts bugs and suggestions, private uploads and optional contact by email, Discord, Telegram or WhatsApp. Each report receives a reference.
- [Team access](https://the-last-teacher.vercel.app/en/admin) provides filters, report details, private downloads, status changes, removal and bilingual website patch publishing.
- Open pull requests against `Developer` first. Open the PR to `main` after validation passes. Use descriptive branch names and remove temporary branches after merging.

## Desenvolvimento / Development

Use Node.js 24 LTS e npm / Use Node.js 24 LTS and npm.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run dev
```

`npm run verify` checks Prettier, ESLint, TypeScript, unit tests, the production build and Playwright E2E. The suite starts that production build against an isolated PGlite database with PostgreSQL semantics and test-only private storage and authentication. Production provider validation is separate. See [architecture and operations](docs/ARCHITECTURE.md).

[Prompt da auditoria / Audit prompt](docs/PROMPT-AUDITORIA.md) · [Relatório de segurança / Security audit](docs/AUDITORIA-SEGURANCA.md)

O trailer, o logotipo e os sprites são os arquivos do projeto The Last Teacher. A fonte Press Start 2P acompanha sua [licença OFL](public/media/OFL.txt).

The trailer, logo and sprites are The Last Teacher project assets. Press Start 2P includes its [OFL license](public/media/OFL.txt).
