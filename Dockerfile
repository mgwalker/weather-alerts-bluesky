FROM node:26

WORKDIR /app
ADD ./at.js /app/
ADD ./fips.json /app/
ADD ./main.js /app/
ADD ./package*.json /app/

RUN npm ci
RUN touch .env

CMD ["node", "main.js"]