<template>
  <div :id="'post-node-' + postNode.id" class="post-node-contanier">
    <el-card class="box-card" style="">
      <template #header>
        <slot name="post-head">
          <PostNodeHead :postNode="postNode" />
        </slot>
      </template>
      <div class="text item" style="white-space: pre-wrap">
        <template v-for="(item, index) in postList" :key="index">
          <div style="margin-bottom: 10px" v-if="item.showStatus">
            <PostNode :postNode="item" />
          </div>
        </template>
        <PostText :text="postNode?.value || ''" />
        <div v-for="(item, index) in mediaUrl" :key="index">
          <video
            v-if="item.type === 'video'"
            :src="item.url"
            :poster="item.thumbnailUrl"
            controls
            preload="metadata"
            style="max-width: 100%; max-height: 360px; border-radius: 4px"
          ></video>
          <el-image
            v-else
            style="width: 150px; height: 150px"
            :src="item.thumbnailUrl"
            :preview-src-list="[item.url]"
            :initial-index="1"
            :hide-on-click-modal="true"
            fit="cover"
          >
          </el-image>
        </div>
        <slot name="sage-name"> </slot>
        <div style="text-align: right; font-size: 10px; color: var(--theme-secondary)">
          <div v-if="deleteStatus" @click="deletePost(postNode?.id)">
            删除我的串
          </div>
          <div v-if="recoverStatus" @click="recoverPost(postNode?.id)">
            恢复我的串
          </div>
          <div>
            <el-popconfirm
              :title="sageInfo.addInfo"
              @confirm="sageAdd(postNode?.id)"
            >
              <template #reference>
                支持SAGE：{{ postNode?.sageAddCount || 0 }}
              </template>
            </el-popconfirm>
          </div>
          <div>
            <el-popconfirm
              :title="sageInfo.subInfo"
              @confirm="sageSub(postNode?.id)"
            >
              <template #reference>
                反对SAGE：{{ postNode?.sageSubCount || 0 }}
              </template>
            </el-popconfirm>
          </div>
        </div>
      </div>
      <div
        v-for="(item, index) in postNode?.lastReplyArr"
        :key="index"
        class="card-reply"
      >
        {{ item.name }}: {{ item.value
        }}<span v-if="item.mediaUrl != '[]'"> (查看图片)</span>
      </div>
      <slot name="reply-count"> </slot>
    </el-card>
  </div>
</template>
<script lang="ts">
import axios from "axios";
import {
  defineComponent,
  provide,
  reactive,
  ref,
  toRefs,
  watch,
  Ref,
} from "vue";
import PostText from "./PostText.vue";
import PostNodeHead from "./PostNodeHead.vue";
import store from "../store";
import { ElMessage } from "element-plus";
interface PostNode {
  id: number;
}
export default defineComponent({
  name: "PostNode",
  components: {
    PostText,
    PostNodeHead,
  },
  props: {
    postNode: Object,
    userId: Number,
  },
  setup(props) {
    interface PostNodeItem {
      id: number;
      showStatus?: boolean;
      [key: string]: any;
    }

    let res = reactive({
      postList: [] as PostNodeItem[],
    });
    let sageInfo = reactive({
      addInfo: "你要sage它吗？",
      addStatus: 0,
      subInfo: "你要反对sage它吗？",
      subStatus: 0,
    });
    if (props.userId !== undefined) {
      let addData = (props.postNode as { sageAddId: Array<Number> }).sageAddId;
      if (addData != null && addData.indexOf(props.userId) !== -1) {
        sageInfo.addInfo = "你要取消sage它吗";
        sageInfo.addStatus = 1;
      }
      let subData = (props.postNode as { sageSubId: Array<Number> }).sageSubId;
      if (subData != null && subData.indexOf(props.userId) !== -1) {
        sageInfo.subInfo = "你要取消反对sage它吗";
        sageInfo.subStatus = 1;
      }
    }
    let getPostNode = (postId: number) => {
      let ok = false;
      for (let i = 0; i < res.postList.length; i++) {
        if (res.postList[i]["id"] === Number(postId)) {
          ok = true;
          // 清除展示
          res.postList.splice(i, 1);
        }
      }
      if (ok === false) {
        // 缓存查找
        let post = store.getters.getPost(Number(postId));
        if (post === null) {
          axios.get("forum/get?postId=" + postId).then((response) => {
            res.postList.push(response.data.data);
            (res.postList[res.postList.length - 1] as any)["showStatus"] = true;
            store.commit("addPost", res.postList[res.postList.length - 1]);
          });
        } else {
          res.postList.push(post);
          (res.postList[res.postList.length - 1] as any)["showStatus"] = true;
        }
      }
    };
    let mediaUrl = ref([] as any[]);
    let getMediaUrl = () => {
      if (props.postNode !== undefined) {
        if (props.postNode.mediaUrl !== "") {
          mediaUrl.value = eval("(" + props.postNode.mediaUrl + ")");
        } else {
          mediaUrl.value = [];
        }
      }
    };
    getMediaUrl();
    provide("getPostNode", getPostNode);
    let sageAdd = (postId: number) => {
      axios.defaults.headers.common["Authorization"] =
        store.getters.getAuthToken;
      axios.get("forum/sage/add?postId=" + postId).then((response) => {
        if (response.data.data) {
          addMessage();
          (props.postNode as { sageAddCount: number }).sageAddCount += 1;
          if (sageInfo.subStatus == 1) {
            (props.postNode as { sageSubCount: number }).sageSubCount -= 1;
            sageInfo.subStatus = 0;
          }
          sageInfo.addStatus = 1;
        } else if (
          response.data.data !== undefined &&
          response.data.data === false
        ) {
          subMessage();
          (props.postNode as { sageAddCount: number }).sageAddCount -= 1;
          sageInfo.addStatus = 0;
        }
      });
    };
    let addMessage = () => {
      ElMessage("添加成功");
    };
    let subMessage = () => {
      ElMessage("取消成功");
    };
    let sageSub = (postId: number) => {
      axios.defaults.headers.common["Authorization"] =
        store.getters.getAuthToken;
      axios.get("forum/sage/sub?postId=" + postId).then((response) => {
        if (response.data.data) {
          addMessage();
          (props.postNode as { sageSubCount: number }).sageSubCount += 1;
          if (sageInfo.addStatus == 1) {
            (props.postNode as { sageAddCount: number }).sageAddCount -= 1;
            sageInfo.addStatus = 0;
          }
          sageInfo.subStatus = 1;
        } else if (
          response.data.data !== undefined &&
          response.data.data === false
        ) {
          subMessage();
          (props.postNode as { sageSubCount: number }).sageSubCount -= 1;
          sageInfo.subStatus = 0;
        }
      });
    };
    let deleteMessage = () => {
      ElMessage({
        message: "删除成功",
        type: "success",
      });
    };
    let recoverMessage = () => {
      ElMessage({
        message: "恢复成功",
        type: "success",
      });
    };
    let deleteStatus: Ref<boolean> = ref(
      props.userId == props.postNode?.userId && props.postNode?.status == 0
    );
    let recoverStatus: Ref<boolean> = ref(
      props.userId == props.postNode?.userId && props.postNode?.status == 2
    );
    // 删除帖子
    let deletePost = (postId: number) => {
      axios.defaults.headers.common["Authorization"] =
        store.getters.getAuthToken;
      axios.get("forum/delete/ownPost?postId=" + postId).then((response) => {
        if (response.data.data.status == true) {
          deleteStatus.value = false;
          recoverStatus.value = true;
          deleteMessage();
        }
      });
    };
    // 恢复帖子
    let recoverPost = (postId: number) => {
      axios.defaults.headers.common["Authorization"] =
        store.getters.getAuthToken;
      axios.get("forum/recover/ownPost?postId=" + postId).then((response) => {
        if (response.data.data.status == true) {
          deleteStatus.value = true;
          recoverStatus.value = false;
          recoverMessage();
        }
      });
    };
    watch(props, () => {
      getMediaUrl();
    });
    let userId = props.userId;
    return {
      sageInfo,
      ...toRefs(props),
      sageAdd,
      sageSub,
      ...toRefs(res),
      getPostNode,
      mediaUrl,
      userId,
      deletePost,
      recoverPost,
      deleteStatus,
      recoverStatus,
    };
  },
});
</script>
<style>
.post-node-contanier {
  background-color: var(--bg-tertiary) !important;
  border-radius: 8px;
}

.box-card {
  background-color: var(--bg-tertiary) !important;
  border: 1px solid var(--theme-primary) !important;
  color: var(--text-primary) !important;
  transition: all 0.3s ease;
  border-radius: 8px;
}

.box-card:hover {
  border-color: var(--theme-primary) !important;
  box-shadow: 0 0 8px var(--shadow-light);
}

.el-card__header {
  background-color: var(--bg-secondary) !important;
  border-bottom-color: var(--border-primary) !important;
  color: var(--theme-secondary) !important;
}

.el-card__body {
  background-color: var(--bg-tertiary) !important;
  color: var(--text-primary) !important;
}

.post-node-contanier div.card-header {
  font-size: 10px;
  color: var(--theme-secondary);
}

.post-node-contanier div.card-reply {
  font-size: 10px;
  color: var(--text-primary);
  margin-bottom: 5px;
}

/* 文字内容样式 */
.text.item {
  color: var(--text-primary);
  line-height: 1.6;
}

/* PostText组件中的链接和按钮样式 */
.text.item a {
  color: var(--text-secondary) !important;
  text-decoration: none;
  transition: color 0.3s ease;
}

.text.item a:hover {
  color: var(--theme-primary) !important;
}

.text-item .el-button {
  color: var(--theme-secondary) !important;
  background: none;
  border: none;
  padding: 0;
  font-size: inherit;
  transition: color 0.3s ease;
  text-decoration: underline;
}

.text-item .el-button:hover {
  color: var(--theme-primary) !important;
  text-decoration: none;
}

/* 右侧操作区域样式 */
div[style*="text-align: right; font-size: 10px"] {
  color: var(--text-primary) !important;
}

div[style*="text-align: right; font-size: 10px"] div {
  cursor: pointer;
  transition: color 0.3s ease;
  margin: 2px 0;
}

div[style*="text-align: right; font-size: 10px"] div:hover {
  color: var(--theme-primary) !important;
}

/* 图片样式 */
.el-image {
  border-radius: 4px;
  border: 1px solid var(--border-primary) !important;
  transition: border-color 0.3s ease;
}

.el-image:hover {
  border-color: var(--theme-primary) !important;
}

/* 视频播放器样式 */
video {
  border: 1px solid var(--border-primary) !important;
  border-radius: 4px;
  background-color: #000;
}

/* 弹出确认框样式 */
.el-popconfirm {
  color: var(--text-primary);
}

.el-popconfirm__reference {
  color: var(--text-primary);
  cursor: pointer;
  transition: color 0.3s ease;
}

.el-popconfirm__reference:hover {
  color: var(--theme-primary);
}

/* 嵌套的PostNode样式 */
div[style*="margin-bottom: 10px"] {
}

/* 按钮样式 */
.el-button {
  background-color: var(--bg-tertiary);
  border-color: var(--border-primary);
  color: var(--text-primary);
}

.el-button:hover {
  background-color: var(--bg-secondary);
  border-color: var(--theme-primary);
  color: var(--theme-primary);
}

.el-button--primary {
  background-color: var(--theme-primary);
  border-color: var(--theme-primary);
  color: var(--text-inverse);
}

/* 消息提示框样式 */
.el-message {
  background-color: var(--bg-tertiary);
  border-color: var(--border-primary);
  color: var(--text-primary);
}

.el-popover {
  background-color: var(--bg-tertiary);
  border-color: var(--border-primary);
  color: var(--text-primary);
}

.el-popconfirm__main {
  color: var(--text-primary);
}

.el-popconfirm__footer .el-button {
  background-color: var(--bg-secondary);
  border-color: var(--border-primary);
  color: var(--text-primary);
}

.el-popconfirm__footer .el-button--primary {
  background-color: var(--theme-primary);
  border-color: var(--theme-primary);
  color: var(--text-inverse);
}

/* #post-node-contanier div.el-card__body {
  min-height: 50px;
  padding-bottom: 5px;
} */
</style>
