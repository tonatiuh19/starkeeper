import "dotenv/config";
import { purgeTestFixtures } from "../api/index";

purgeTestFixtures()
  .then((result) => {
    console.log(`✅ Removed ${result.tenants} test tenant(s) and ${result.users} test user(s).`);
  })
  .catch((error) => {
    console.error(`❌ Cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
