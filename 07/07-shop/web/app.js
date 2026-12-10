// The page doesn't know where the API is: it comes from the address, ?api=http://...
const API_URL = new URLSearchParams(location.search).get("api");
const status = document.querySelector("#status");

const showProducts = (data) => {
  const rows = data.products.map((product) => {
    const row = document.createElement("tr");
    for (const value of [product.title, product.category, `$${product.price}`]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });

  document.querySelector("#products").replaceChildren(...rows);
  status.textContent = `${data.count} returned, ${data.scannedCount} read by DynamoDB`;
};

const loadProducts = async () => {
  const params = new URLSearchParams();
  const category = document.querySelector("#category").value;
  const maxPrice = document.querySelector("#maxPrice").value;

  if (category) {
    params.set("category", category);
  }
  if (maxPrice) {
    params.set("maxPrice", maxPrice);
  }

  const response = await fetch(`${API_URL}/products?${params}`);
  showProducts(await response.json());
};

const search = () => {
  status.textContent = "Loading...";
  loadProducts().catch((error) => {
    status.textContent = `Error: ${error.message}. Open the browser console for details.`;
  });
};

document.querySelector("#search").addEventListener("submit", (event) => {
  event.preventDefault();
  search();
});

if (API_URL) {
  search();
} else {
  status.textContent = "Add ?api=<URL from npm run url> to this page's address.";
}
