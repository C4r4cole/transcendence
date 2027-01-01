Donc, La database est gérée par Prisma, parce qu'en soit elle est dans un autre container donc ça sert à rien de la cehrcher ici. Mais. Sa structure est définie par un ~~~~contrat~~~~~qui s'appelle contract.prisma, très cool.
La structure de ce contrat est lui même stocké dans le dossier "migrations". Quand j'ajoute ou retire ou modifie quelque chose dans ce contrat, je dois effectuer une "migration"
npm run contract:emit -> equivalent du commit
npx --no-install prisma migration plan --name add_phone -> equivalent du push (pourquoi c'est plus prisma db migrate --no-advance-ref ?)

Reste à voir comment y ajouter de l'authentification, des checks, etc. Aussi, les mots de passe de db sont pas au point, certains trainent dans le dockercompose tel quels donc bof mais voilà.
