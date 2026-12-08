<script setup lang="ts">
import { ref } from 'vue';
import { VButton } from '@halo-dev/components';
import { testAiConnection } from '../../web/core/ai-test.js';
const props=defineProps<{kind:'vision'|'calendar';values?:Record<string,unknown>}>();
const busy=ref(false),message=ref(''),failed=ref(false);
async function run(){
  if(busy.value)return;busy.value=true;failed.value=false;message.value='';
  try{const result=await testAiConnection(props.kind,props.values||{});message.value=result.message+' · '+result.model+' · '+(result.elapsedMs/1000).toFixed(1)+' 秒';}
  catch(error){failed.value=true;message.value=error instanceof Error?error.message:'测试失败，请稍后重试';}
  finally{busy.value=false;}
}
</script>
<template>
  <div class="mb-4">
    <VButton type="default" :loading="busy" :disabled="busy" @click="run">{{busy?'测试中':kind==='vision'?'测试截图模型':'测试公告模型'}}</VButton>
    <p v-if="message" role="status" class="mt-2 text-sm" :class="failed?'text-red-600':'text-green-700'">{{message}}</p>
  </div>
</template>
