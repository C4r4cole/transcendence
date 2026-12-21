# ft_transcendence

## Démarrage avec Docker Compose

### Prérequis

- Docker avec Docker Compose (`docker compose`).
- Un navigateur web.

### Configuration

Depuis la racine du dépôt, tu peux créer ta configuration locale :

```bash
cp .env.example .env
```

La variable `HTTPS_PORT` définit le port HTTPS publié sur la machine hôte. Sa valeur par défaut est `8443`. Le fichier `.env` est ignoré par Git.

### Lancement

```bash
docker compose up --build
```

Compose construit et lance les deux services. Nginx sert le frontend React en HTTPS et transmet les connexions WebSocket à Fastify sur le réseau interne de Compose. Seul le port HTTPS de Nginx est publié sur l'interface locale de la machine.

Ouvre [https://localhost:8443/](https://localhost:8443/) dans ton navigateur, en adaptant le port si tu as modifié `HTTPS_PORT`.

Au premier démarrage, Nginx utilise un script pour générer un certificat TLS auto-signé et sa clé privée. Le navigateur affiche donc un avertissement de sécurité lors du premier accès. Accepte le certificat local pour accéder à l'application en développement. Les connexions WebSocket utilisent WSS.

Les certificats sont conservés dans le volume Docker `certs` entre les recréations des conteneurs.

### Arrêt

Dans un autre terminal, depuis la racine du dépôt :

```bash
docker compose down
```

Cette commande arrête et supprime les conteneurs et le réseau Compose, en conservant le volume des certificats.
