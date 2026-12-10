# Shop products in DynamoDB, then a shop page in S3: lesson 07, finished

The finished code for both parts of lesson 07, in the same folder you typed in.

**Part 1.** A small shop API, the running example from lecture 03 (`GET /proizvodi/42`), on a **DynamoDB**
table. The table's keys come from the questions the shop asks (the access patterns from lecture 04), so most
requests are a **Query** and not a **Scan**. Every list response shows how many items DynamoDB read
(`scannedCount`) next to how many it returned (`count`), so you can see what each request costs.

**Part 2.** Customers use a browser, so a small web page (HTML, CSS and JavaScript) lives in an **S3
bucket** set up as a static website, and calls the API from the browser. The browser blocks that call until
the API says the page may read it: that's **CORS**.

Everything runs on **[MiniStack](https://github.com/ministackorg/ministack)**, a free local AWS emulator
in Docker, and is deployed with **Serverless Framework v3**. Nothing goes to a real AWS account.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagrams and the table design.

| Question | Request | DynamoDB operation |
|---|---|---|
| All products | `GET /products` | `Scan` (no key in the question) |
| Products up to a price | `GET /products?maxPrice=10` | `Scan` + `FilterExpression` |
| All products in a category | `GET /products?category=groceries` | `Query` on the table (`category`) |
| Products in a category up to a price | `GET /products?category=groceries&maxPrice=10` | `Query` on the `CategoryPriceIndex` GSI |
| One product | `GET /products/{category}/{id}` | `GetItem` (`category` + `productId`) |

| What | Where |
|---|---|
| The page's files | `web/` → S3 bucket `products-web-local`, a static website |
| Who may read those files | the bucket policy: anyone (`"Principal": "*"`), read only (`s3:GetObject`) |
| Putting the files into the bucket | `scripts/upload-web.js` (`PutObject` with a `ContentType`), run with `npm run upload` |
| The page calling the API | `fetch` in `web/app.js`; the API's URL comes from `?api=` in the page address |
| Letting the page read the API's answers | `provider.httpApi.cors` in `serverless.yml`, for the page's origin only |

## Prerequisites

- **Docker** with Compose v2 (`docker compose version` should work)
  - macOS / Windows: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
  - Linux: Docker Engine + the `docker-compose-plugin` package
- **Chrome or Firefox** for part 2. The local URLs use `*.localhost` names, which these browsers resolve by
  themselves.

You don't need Node.js, npm, the AWS CLI or an AWS account.

## Quick start

1. Start MiniStack (`localhost:4566`) and StackDeck, a web console for it (`localhost:4577`):

   ```sh
   docker compose up -d
   ```

2. Install the npm packages, deploy, fill the table, upload the page and print the API's URLs. On Windows,
   write `bin\npm` instead of `./bin/npm`.

   ```sh
   ./bin/npm install
   ./bin/npm run deploy
   ./bin/npm run invoke -- seedProducts
   ./bin/npm run upload
   ./bin/npm run url
   ```

   `seedProducts` writes the 7 products from `functions/products-data.js` with one `BatchWriteItem` and
   prints `{ "seeded": 7 }`. `npm run url` prints one line per route:

   ```
   GET http://4724d766.execute-api.localhost:4566/products
   GET http://4724d766.execute-api.localhost:4566/products/{category}/{id}
   ```

   The API ID (`4724d766` above) is new every time MiniStack starts, so copy yours from this output.

3. Open the page, with your own API ID:

   ```
   http://products-web-local.s3-website.localhost:4566/index.html?api=http://4724d766.execute-api.localhost:4566
   ```

   Always write `/index.html`: MiniStack lists the bucket's files for `/` instead of serving the index
   document. Real AWS serves `index.html` for `/` too.

> MiniStack keeps everything in memory. After `docker compose down`, run `npm run deploy`,
> `npm run invoke -- seedProducts` and `npm run upload` again, and use the new API ID.

## Calling the API

```sh
API=http://4724d766.execute-api.localhost:4566   # use your own ID

curl "$API/products"
curl "$API/products?maxPrice=10"
curl "$API/products?category=groceries"
curl "$API/products?category=groceries&maxPrice=10"
curl "$API/products/groceries/3"
curl -i "$API/products/groceries/99"     # 404
```

Keep the address in quotes: in zsh (the macOS terminal) an unquoted `?` is a file-name wildcard.

What each list request reads and returns, with the 7 seeded products:

| Request | Operation | `count` | `scannedCount` |
|---|---|---|---|
| `/products` | Scan | 7 | 7 |
| `/products?maxPrice=10` | Scan + filter | 2 | **7** |
| `/products?category=groceries` | Query | 3 | 3 |
| `/products?category=groceries&maxPrice=10` | Query on GSI | 2 | 2 |
| `/products?category=Groceries` | Query | **0** | 0 |

Three things to notice:

- **A filter doesn't make a Scan cheaper.** `?maxPrice=10` returns 2 products, but DynamoDB still read all
  7. You pay for what is read. With 10 million products you would read 10 million.
- **A key is an exact string.** `Groceries` is not `groceries`, so the Query finds nothing. The usual fix
  is to normalize the value (for example to lower case) the same way before every write and every read.
- **`GET /products/3` doesn't exist.** `GetItem` needs the whole primary key, `category` and
  `productId`. If the app only knew the id, it would need a GSI with `productId` as its partition key.

## The table

| Setting | Value |
|---|---|
| Table name | `products-local` (`products-${sls:stage}`) |
| Partition key | `category` (String) |
| Sort key | `productId` (String) |
| GSI `CategoryPriceIndex` | partition key `category`, sort key `price` (Number) |
| Billing mode | `PAY_PER_REQUEST` (on-demand) |

The partition key answers "all products in a category" with one Query. The sort key makes `category` +
`productId` unique, so two products in the same category don't overwrite each other. The GSI keeps a copy
of the items ordered by `price` inside each category, which lets the Query use a range condition
(`price <= 10`) instead of a filter. [ARCHITECTURE.md](ARCHITECTURE.md) shows how each question maps to a
key.

## Seeing what the Lambdas print

```sh
./bin/npm run logs -- listProducts
```

```
INFO	Request: GET /products
INFO	Query params: { category: 'groceries', maxPrice: '10' }
INFO	Path params: {}
INFO	Body: null
INFO	Count: 2 ScannedCount: 2
```

The same logs are in StackDeck: http://localhost:4577 → **CloudWatch** →
`/aws/lambda/products-db-local-listProducts`.

## What you see

The line under the form shows what each search costs, as in part 1:

| Search | Line under the form |
|---|---|
| All categories | `7 returned, 7 read by DynamoDB` |
| All categories, max price 10 | `2 returned, 7 read by DynamoDB` |
| Groceries | `3 returned, 3 read by DynamoDB` |
| Groceries, max price 10 | `2 returned, 2 read by DynamoDB` |

## Why the browser needs CORS

The page comes from one address (`http://products-web-local.s3-website.localhost:4566`) and calls another
(`http://<id>.execute-api.localhost:4566`). Scheme, host and port together make an **origin**, and these
are two different origins.

By default a browser does not let a page read answers from another origin (the *same-origin policy*). It
protects the user: without it, any site you open could read your e-mail or your bank in your name. The API
can lift the rule for chosen origins by adding a header to its answers:

```
Access-Control-Allow-Origin: http://products-web-local.s3-website.localhost:4566
```

`provider.httpApi.cors` in `serverless.yml` tells API Gateway to add it, for our page's origin only and
for `GET` only. The Lambdas don't change.

Without it, the page shows `Error: Failed to fetch`, and the browser console says the request was
*blocked by CORS policy*. `curl` keeps working, because only browsers enforce CORS. You can see who gets
the header:

```sh
API=http://4724d766.execute-api.localhost:4566   # use your own ID

curl -s -D - -o /dev/null -H "Origin: http://products-web-local.s3-website.localhost:4566" "$API/products" | grep -i access-control
curl -s -D - -o /dev/null -H "Origin: http://evil.example" "$API/products" | grep -i access-control   # nothing
```

## The bucket

- `WebsiteConfiguration` makes the bucket a website, with `index.html` as its start page.
- `WebBucketPolicy` is a **resource-based policy** (lecture 02): it sits on the bucket and says who may use
  it, which is why it has a `Principal`. `"*"` means anyone, because shoppers aren't signed in, and they
  may only read files (`s3:GetObject`) in the bucket (`.../products-web-local/*`). The Lambdas' role in
  `provider.iam` is the other kind, an identity-based policy.
- `PublicAccessBlockConfiguration`: new buckets on AWS block public access by default, so nobody publishes
  private files by accident. `BlockPublicPolicy: false` and `RestrictPublicBuckets: false` allow this one
  public bucket policy; without them real AWS refuses it.
- On real AWS, bucket names are global, so `products-web-local` may be taken: add something of your own to
  it. The site's address is then `http://<bucket>.s3-website-us-east-1.amazonaws.com`, and that is the
  origin to put in `allowedOrigins`.

## Uploading the page

`scripts/upload-web.js` sends every file in `web/` to the bucket with `PutObjectCommand`, the S3
counterpart of DynamoDB's `PutCommand`.

- `ContentType` matters: S3 stores bytes, and a browser downloads a file instead of showing it when it
  doesn't know it's `text/html`.
- `forcePathStyle` is only for MiniStack, which wants the bucket name in the path, not in the host name.
- `@aws-sdk/client-s3` is under `devDependencies`, because the script runs on your machine (in the `node`
  container), not in a Lambda.

## StackDeck

http://localhost:4577 looks like the AWS Console. In this lesson the most useful pages are:

- **DynamoDB** → `products-local`: the items, the key schema and the `CategoryPriceIndex` index
- **API Gateway** → `local-products-db`: the two routes
- **S3** → `products-web-local`: the page's files (part 2)
- **CloudFormation**: the `products-db-local` stack
- **CloudWatch**: the Lambda logs

## npm scripts

| Command | What it does |
|---|---|
| `npm run deploy` | Deploys the CloudFormation stack (table, Lambdas, API, bucket, bucket policy) |
| `npm run invoke -- seedProducts` | Writes the 7 products into the table |
| `npm run upload` | Uploads the files in `web/` to the bucket |
| `npm run url` | Prints working URLs for every route |
| `npm run logs -- <function>` | Prints a function's logs |
| `npm run invoke -- <function> --data '<event JSON>'` | Calls a function directly, without HTTP |
| `npm run info` | Shows what's deployed |
| `npm run remove` | Deletes the stack (and the table with its data) |

## Using `node`, `npm`, `npx` and `sls` without installing Node

The `bin/` folder contains wrapper scripts that run the command in a Node.js container (the `node`
service in `docker-compose.yml`). Activate them once per terminal, **from the project root**:

| Shell | Activate | Undo |
|---|---|---|
| macOS / Linux (bash, zsh) | `source bin/activate` | `deactivate_node` |
| Windows PowerShell | `.\bin\activate.ps1` | close the window |
| Windows cmd.exe | `bin\activate.cmd` | close the window |

If PowerShell says *"running scripts is disabled on this system"*, paste this line instead:

```powershell
$env:PATH = "$PWD\bin;$env:PATH"
```

## Project layout

```
├── functions/
│   ├── seedProducts.js     # BatchWriteItem: fills the table from products-data.js
│   ├── listProducts.js     # GET /products                   Scan, Query or Query on the GSI
│   ├── getProduct.js       # GET /products/{category}/{id}   GetItem
│   ├── products-data.js    # the 7 products, with their category + productId keys
│   ├── db.js               # one DynamoDB client shared by all functions
│   └── http.js             # logRequest() and json() helpers from lesson 06
├── web/
│   ├── index.html          # the shop page: a form and a table
│   ├── app.js              # reads ?api=, calls GET /products with fetch, fills the table
│   └── style.css
├── scripts/
│   └── upload-web.js       # PutObject for every file in web/, with its ContentType
├── docs/
│   ├── architecture-part1.png   # diagrams used in ARCHITECTURE.md
│   ├── architecture-part2.png
│   ├── architecture-part1.py    # sources of the diagrams
│   └── architecture-part2.py
├── serverless.yml          # functions, routes, IAM, the table and its GSI, CORS, the bucket and its policy
├── package.json            # AWS SDK for DynamoDB (dependencies), S3 SDK + serverless (devDependencies)
├── docker-compose.yml      # ministack, stackdeck, node (used by bin/)
└── bin/                    # node/npm/npx/sls wrappers
```

## How it works

Part 1, the API:

- The table is defined in `resources:` as plain CloudFormation (`AWS::DynamoDB::Table`). Every attribute
  used in a key, on the table or on the GSI, must be listed in `AttributeDefinitions`; other attributes
  (`title`) are not declared anywhere.
- `listProducts` picks the operation from the question: no `category` means a Scan, `category` means a
  Query on the table, `category` and `maxPrice` mean a Query on `CategoryPriceIndex`. `count` and
  `scannedCount` in the response are DynamoDB's own `Count` and `ScannedCount`. A missing `maxPrice` (or
  `0`) means no price limit.
- `provider.iam.role.statements` allows exactly the operations the code uses. The second `Resource`,
  `.../table/products-local/index/*`, is the GSI: a Query on an index needs permission on the index's own
  ARN. MiniStack doesn't check IAM, but real AWS answers `AccessDeniedException` without it.
- `seedProducts` has no `events`, so it has no URL. You run it with `npm run invoke`.
- The functions are ES modules (`import` / `export`), so `package.json` has `"type": "module"`. AWS
  Lambda treats a `.js` file as CommonJS without it.
- `serverless deploy` zips the project with the `dependencies` from `node_modules` (the AWS SDK) and
  leaves out the `devDependencies`. MiniStack doesn't include the SDK, so we bring our own.
- MiniStack emulates AWS on port 4566 and runs only the services in `SERVICES` in `docker-compose.yml`.
  **serverless-localstack** sends the `local` stage's AWS calls to it.

Part 2, the page:

- Opening the page makes the browser fetch `index.html`, `style.css` and `app.js` from the bucket. No
  Lambda runs for that.
- `app.js` reads the API's URL from `?api=` (it changes every time MiniStack starts), builds
  `?category=...&maxPrice=...` with `URLSearchParams`, calls `GET /products` with `fetch` and shows
  `count`, `scannedCount` and the products. It fills the table with `textContent`, so a product title can't
  inject HTML into the page.
- The browser sends the page's origin in an `Origin` header. API Gateway compares it with `allowedOrigins`
  and adds `Access-Control-Allow-Origin` to the answer when it matches.

## Cleaning up

```sh
docker compose down
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `Cannot connect to the Docker daemon` | Start Docker Desktop (or `sudo systemctl start docker` on Linux) |
| `unknown flag: --progress` / `'compose' is not a docker command` | Compose v2 isn't installed as a Docker plugin. With Homebrew + Colima: `brew install docker-compose`, then `mkdir -p ~/.docker/cli-plugins && ln -sfn /opt/homebrew/opt/docker-compose/bin/docker-compose ~/.docker/cli-plugins/docker-compose` |
| `port is already allocated` (4566 or 4577) | Something else uses the port. Stop it, or change the left side of the port mapping in `docker-compose.yml` |
| ``Inaccessible host: `ministack'`` from `npm run deploy` | MiniStack isn't running. Run `docker compose up -d` |
| `zsh: no matches found: http://...?category=...` | Put the address in quotes: `curl "$API/products?category=groceries"` |
| `{"message":"Not Found"}` | Wrong API ID (MiniStack was restarted) or wrong path. Run `npm run url` again |
| `"count": 0` for a category you know is there | The key is an exact string: `groceries`, not `Groceries` |
| Every list is empty, or the page says `0 returned` | MiniStack was restarted and the table is empty. Run `npm run invoke -- seedProducts` |
| `ValidationException ... Type mismatch for Index Key price` | `price` is a Number in the GSI. Write `7.99`, not `"7.99"` |
| `The table does not have the specified index: CategoryPriceIndex` | The index name in `serverless.yml` and in `listProducts.js` must match letter by letter |
| `AccessDeniedException` on real AWS, only for `?category=...&maxPrice=...` | The IAM statement is missing the index ARN (`.../index/*`) |
| `Cannot find package '@aws-sdk/client-dynamodb'` or `'@aws-sdk/client-s3'` | Run `npm install`, check that both `@aws-sdk/*` DynamoDB packages are under `dependencies`, then `npm run deploy` |
| `Error: Failed to fetch`, console says *blocked by CORS policy* | `provider.httpApi.cors` is missing, or not deployed yet. Or the page's address isn't exactly the origin in `allowedOrigins` (for example `http://localhost:4566/products-web-local/index.html` is a different origin) |
| The page says `Add ?api=...` | Add `?api=http://<id>.execute-api.localhost:4566` (from `npm run url`) to the page's address |
| The browser downloads `index.html` instead of showing it | The file was uploaded without `ContentType: "text/html"` |
| You see XML listing the files | You opened `/`. Open `/index.html` |
| `NoSuchBucket` from `npm run upload` | The bucket isn't deployed yet. Run `npm run deploy` |
| `This site can't be reached` for a `*.localhost` address | Use Chrome or Firefox |
| Serverless prints deprecation warnings | Expected: Serverless v3 is no longer updated. They're harmless |
