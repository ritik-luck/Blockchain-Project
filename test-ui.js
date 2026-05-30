const http = require('http');

http.get('http://localhost:3000', (res) => {
  let data = '';
  res.on('data', (chunk) => data += chunk);
  res.on('end', () => {
    console.log("Status:", res.statusCode);
    if(data.includes("CrossChain Escrow")) {
      console.log("Frontend is working!");
    } else {
      console.log("Frontend might be down or broken.");
    }
  });
}).on('error', (err) => {
  console.log("Error fetching localhost:3000:", err.message);
});
