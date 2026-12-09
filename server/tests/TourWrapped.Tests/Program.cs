using System.Text.Json.Nodes;
using TourVirtual.Api.Data;

static void Check(bool test){if(!test)throw new Exception("Wrapped assertion failed");}
static void Reject(JsonObject doc){try{TourWrapped.Normalize(doc);throw new Exception("Expected validation rejection");}catch(InvalidDataException){}}
var project=JsonNode.Parse("""
{"title":"Hoyo 20","sourceId":"current","private":"secret","source":{"name":"Tour","category":"A","weeks":["S1"],"teams":[{"id":"a","name":"Equipo","members":["private"],"weeks":[{"score":"-7","points":500,"place":1,"money":3000,"paid":true}]}]},"slides":[{"id":"s1","type":"quiz","tone":"forest","title":"Quiz","options":["A","B"],"answer":0,"enabled":true}]}
""")!.AsObject();
var clean=TourWrapped.Normalize(project);
Check(clean["private"] is null && clean["source"]!["teams"]![0]!["members"] is null);
Check(clean["source"]!["teams"]![0]!["weeks"]![0]!["paid"] is null);
Check(clean["slides"]![0]!["answer"]!.GetValue<int>()==0);
var bad=project.DeepClone().AsObject();bad["slides"]![0]!["answer"]=3;Reject(bad);
bad=project.DeepClone().AsObject();bad["slides"]![0]!["image"]="data:image/svg+xml;base64,PHN2Zz4=";Reject(bad);
bad=project.DeepClone().AsObject();bad["slides"]![0]!["title"]=new string('x',121);Reject(bad);
bad=project.DeepClone().AsObject();bad["source"]!["teams"]!.AsArray().Add(project["source"]!["teams"]![0]!.DeepClone());Reject(bad);
bad=project.DeepClone().AsObject();bad["slides"]!.AsArray().Add(project["slides"]![0]!.DeepClone());Reject(bad);
bad=project.DeepClone().AsObject();bad["source"]!["teams"]![0]!["weeks"]![0]!["score"]="-100";Reject(bad);
bad=project.DeepClone().AsObject();bad["slides"]![0]="bad";Reject(bad);
Check(clean["slides"]![0]!["typography"]!["title"]!.GetValue<double>()==100);
var sized=project.DeepClone().AsObject();sized["slides"]![0]!["typography"]=new JsonObject{["title"]=145,["body"]=85};
var restored=TourWrapped.Normalize(JsonNode.Parse(TourWrapped.Normalize(sized).ToJsonString()));
Check(restored["slides"]![0]!["typography"]!["title"]!.GetValue<double>()==145);
Check(restored["slides"]![0]!["typography"]!["body"]!.GetValue<double>()==85);
sized["slides"]![0]!["typography"]!["title"]=900;Reject(sized);
sized["slides"]![0]!["typography"]="invalid";Reject(sized);
Console.WriteLine("Wrapped validation: 15 checks passed.");
