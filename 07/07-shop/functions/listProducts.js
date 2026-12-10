import { QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { db, TABLE_NAME } from "./db.js";
import { logRequest, json } from "./http.js";

// No key in the question: Scan reads every item in the table.
const scanAll = () => db.send(new ScanCommand({ TableName: TABLE_NAME }));

// The filter runs after the read, so it still reads every item.
const scanByPrice = (maxPrice) =>
  db.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: "price <= :max",
      ExpressionAttributeValues: { ":max": maxPrice },
    }),
  );

// Partition key: reads only that category's items.
const queryByCategory = (category) =>
  db.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "category = :category",
      ExpressionAttributeValues: { ":category": category },
    }),
  );

// GSI: same category, plus a range condition on its sort key price.
const queryByCategoryAndPrice = (category, maxPrice) =>
  db.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: "CategoryPriceIndex",
      KeyConditionExpression: "category = :category AND price <= :max",
      ExpressionAttributeValues: { ":category": category, ":max": maxPrice },
    }),
  );

const handler = async (event) => {
  logRequest(event);

  const category = event.queryStringParameters?.category;
  const maxPrice = Number(event.queryStringParameters?.maxPrice ?? 0);

  let result;
  if (category && maxPrice) {
    result = await queryByCategoryAndPrice(category, maxPrice);
  } else if (category) {
    result = await queryByCategory(category);
  } else if (maxPrice) {
    result = await scanByPrice(maxPrice);
  } else {
    result = await scanAll();
  }

  console.log("Count:", result.Count, "ScannedCount:", result.ScannedCount);

  return json(200, { count: result.Count, scannedCount: result.ScannedCount, products: result.Items });
};

export { handler };
