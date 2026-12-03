// Usage: node --env-file=.env scripts/budget-cpu.mjs <fromISO> <toISO> [worker=papertwig-spike-01]
// Slice 8: Worker CPU time and wall time over a window, from the GraphQL Analytics API
// (workersInvocationsAdaptive). The API cannot split by path, so run page loads and
// submits in separate windows. Uses CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN (Account
// Analytics: Read), the same token as scripts/ae-query.mjs. Times are in microseconds.
const [from, to, worker = "papertwig-spike-01"] = process.argv.slice(2);
const { CF_ACCOUNT_ID: account, CF_ANALYTICS_TOKEN: token } = process.env;
if (!from || !to || !account || !token) throw new Error("usage: see top of file; needs CF_ACCOUNT_ID, CF_ANALYTICS_TOKEN");

const query = `query($account: String!, $filter: AccountWorkersInvocationsAdaptiveFilter_InputObject) {
  viewer { accounts(filter: { accountTag: $account }) {
    workersInvocationsAdaptive(limit: 10, filter: $filter) {
      sum { requests errors subrequests }
      quantiles { cpuTimeP50 cpuTimeP90 cpuTimeP99 cpuTimeP999 wallTimeP50 wallTimeP99 }
    }
  } }
}`;
const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ query, variables: { account, filter: { scriptName: worker, datetime_geq: from, datetime_leq: to } } }),
});
const json = await res.json();
if (json.errors?.length) throw new Error(JSON.stringify(json.errors));
console.log(JSON.stringify(json.data.viewer.accounts[0].workersInvocationsAdaptive, null, 2));
