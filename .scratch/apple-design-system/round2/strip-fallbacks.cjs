
const fs=require('fs');
const files=["web/components/ArticleBatchDrawer.vue","web/components/ChartDistortionToolbox.vue","web/components/PixelRulerPanel.vue","web/pages/SettingsPage.vue","web/components/AnchoredImageCanvas.vue","web/components/InvestigationTimeline.vue","web/components/EvidenceFlowGraph.vue","web/components/SpeechReadoutButton.vue","web/components/SourceShareDialog.vue"];
let total=0;
for(const f of files){
  const p='D:/tuzheng-main/'+f;
  let s=fs.readFileSync(p,'utf8');
  const before=(s.match(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g)||[]).length;
  s=s.replace(/var\((--[a-z-]+),\s*#[0-9a-fA-F]{3,8}\)/g,'var($1)');
  const after=(s.match(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g)||[]).length;
  fs.writeFileSync(p,s);
  console.log(f,before,'->',after);
  total+=before;
}
console.log('TOTAL removed',total);
