FROM node:22-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /relay
COPY vision-relay.mjs /relay/vision-relay.mjs
ENTRYPOINT ["node", "/relay/vision-relay.mjs"]
CMD ["/config/vision-relay.json"]
