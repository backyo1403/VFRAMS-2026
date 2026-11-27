# Vỏ đóng gói dự phòng (Cloud Run / máy chủ riêng). Deploy chính là Vercel, khi dev KHÔNG cần file này.
# Test local:
#   docker build -t vna-o-chu-hanh-trinh .
#   docker run --rm -p 8080:8080 --env-file .env -e PORT=8080 vna-o-chu-hanh-trinh
FROM node:20-alpine
WORKDIR /app
COPY . .
ENV PORT=8080
EXPOSE 8080
# CMD = đúng lệnh chạy local (npm start): sinh config từ env rồi phục vụ public/
CMD ["npm", "start"]
