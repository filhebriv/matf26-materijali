import { BatchWriteCommand } from "@aws-sdk/lib-dynamodb";
import { db, TABLE_NAME } from "./db.js";
import { products } from "./products-data.js";

const handler = async () => {
  await db.send(
    new BatchWriteCommand({
      RequestItems: {
        [TABLE_NAME]: products.map((product) => ({ PutRequest: { Item: product } })),
      },
    }),
  );

  console.log("Seeded products:", products.length);

  return { seeded: products.length };
};

export { handler };
