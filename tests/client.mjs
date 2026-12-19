// Only synthetic inputs. Use the real HTTP client for both discovery and wire checks.
import { HttpNookApiClient } from "../apps/web/src/api/client.ts";

const client = new HttpNookApiClient(process.argv[2], () => "synthetic");
const bootstrap = await client.getBootstrap();
const key = "synthetic-key";
const version = {expectedVersion: 1, idempotencyKey: key};
const shopping = {...version, assignmentRevision: "r"};
const upload = {treeToken: "tree", mediaId: "m"};
const requests = {};
const calls = {
  getThread:["e","giving"], updateThread:["e","receiving",{action:"send",revision:"r",text:"Hi"},key],
  getMailbox:[],waitForChanges:["cursor"],
  getMe: [], patchMe: [{expectedVersion: 1, displayName: "Test"}],
  createTree: [{seasonId:"s", styleId:"spruce", idempotencyKey:key}],
  getMeTree: ["s","cursor"], patchTree: ["t",{styleId:"spruce", expectedVersion:1}],
  issueTreeLink: ["t",version], revokeTreeLink: ["t",version],
  visitTree: [{token:"tree",cursor:"cursor"}],
  submitWish: [{treeToken:"tree",styleId:"heart",text:"Test",senderMode:"anonymous",idempotencyKey:key}],
  createWishUploadGrant: [{treeToken:"tree",kind:"image",mediaType:"image/png",sizeBytes:1,idempotencyKey:key}],
  completeWishUpload: [{...upload,idempotencyKey:key}], getWishUploadStatus: [upload],
  getWishAttachmentReadUrl: ["t","w","m"],
  getWish: ["t","w"], markWishRead: ["t","w",key], deleteOrnament: ["t","o",1],
  createExchange: [{seasonId:"s",name:"Test",budgetMinor:100,currency:"INR",timeZone:"UTC",
    joinUntil:"2026-12-01T00:00:00Z",revealAt:"2026-12-25T00:00:00Z",challenge:"Test",idempotencyKey:key}],
  getMeExchanges:["s","cursor"], getExchange:["e"], issueExchangeLink:["e",version],
  revokeExchangeLink:["e",version], previewExchange:["invite"],
  joinExchange:[{token:"invite",displayName:"Test",idempotencyKey:key}],
  getExchangeRules:["e"], putExchangeRules:["e",{exclusions:[],expectedVersion:1}],
  getWishlist:["e"], putWishlist:["e",{ideas:"",dislikes:"",city:"",expectedVersion:1}],
  drawExchange:["e",version], getAssignment:["e"], lockAssignment:["e",shopping],
  markPurchased:["e",shopping], leaveExchange:["e",version], endExchange:["e",{...version,confirm:true}],
  getExchangeReveal:["e"],
};
for (const [name,args] of Object.entries(calls)) {
  globalThis.fetch = async (url,init) => {
    requests[name] = {url,method:init.method ?? "GET",headers:Object.fromEntries(init.headers),
      body:init.body && JSON.parse(init.body)};
    return new Response(null,{status:204});
  };
  await client[name](...args);
}
console.log(JSON.stringify({bootstrap,requests}));
