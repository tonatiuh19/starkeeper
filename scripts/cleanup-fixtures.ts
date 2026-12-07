import "dotenv/config";
import { purgeTestFixtures } from "../api/index";

purgeTestFixtures()
  .then((result) => {
    console.log(`✅ Removed ${result.tenants} test tenant(s) and ${result.users} test user(s).`);
    // The API's mysql pool keeps the event loop alive; without this the deploy hung here.
    process.exit(0);
  })
  .catch((error) => {
    console.error(`❌ Cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
