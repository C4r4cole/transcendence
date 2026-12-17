FROM node:24

WORKDIR /usr/local/app

COPY backend ./backend/
COPY shared ./shared/

WORKDIR /usr/local/app/backend
RUN npm ci
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]