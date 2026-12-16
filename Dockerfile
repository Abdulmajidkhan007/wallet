FROM node:alpine
WORKDIR /app
COPY package*.json ./
COPY ./prisma/schema.prisma ./prisma/
COPY prisma.config.ts ./
COPY tsconfig.json ./
RUN npm ci
COPY . .
RUN npm run build
CMD ["npm", "run", "start:prod"]
