<template>
  <div style="border: 10px solid var(--bg-primary)">
    <el-breadcrumb separator="/">
      <el-breadcrumb-item :to="{ path: '/plate/' + plateData.id + '/page/1' }">
        <div style="font-size: 20px; color: var(--theme-secondary); margin-bottom: 5px">
          {{ plateData.name }}
        </div>
      </el-breadcrumb-item>
      <el-breadcrumb-item>
        <div style="font-size: 20px; color: var(--theme-secondary); margin-bottom: 5px">
          No.{{ postId }}
        </div>
      </el-breadcrumb-item>
    </el-breadcrumb>
    <el-input
      id="reply-input"
      v-model="replyInput.value"
      :autosize="{ minRows: 2, maxRows: 4 }"
      type="textarea"
      placeholder="来说点什么吧"
      style="padding-bottom: 5px"
      @input="setInputBuff(Number(postId), replyInput.value)"
    >
    </el-input>
    <el-row>
      <el-col :span="16">
        <div style="text-align: left; display: flex; align-items: center; gap: 8px">
          <el-upload
            class="upload-demo"
            action="https://forum-api.islander.top/img/upload"
            :headers="{ Authorization: authToken }"
            accept="image/*,video/*"
            multiple
            :on-success="
              (response: any, file: any) => {
                getUploadInfo(response, file);
              }
            "
            :on-remove="delUploadInfo"
            :limit="5"
            ref="upload"
          >
            <el-button type="primary" color="var(--theme-primary)">
              <el-icon><film /></el-icon>
            </el-button>
            <template #tip>
              <div class="el-upload__tip">图片/视频大小需小于20MB。</div>
            </template>
          </el-upload>
        </div>
      </el-col>
      <el-col :span="8">
        <div style="text-align: right">
          <el-button-group>
            <el-button
              type="primary"
              color="var(--theme-primary)"
              @click="drawInfo.status = true"
            >
              (`ヮ´ )
            </el-button>
            <el-button
              type="primary"
              @click="
                replyForumPost(postId, replyInput.value, replyInput.mediaUrl)
              "
              color="var(--theme-primary)"
              :loading="postingStatus"
            >
              回复
            </el-button>
          </el-button-group>
        </div>
      </el-col>
    </el-row>
  </div>
  <div>
    <div
      v-for="(item, index) in res.list"
      :key="index"
      style="border: 10px solid var(--bg-primary)"
      v-loading="loadingStatus"
    >
      <PostNode :postNode="item" :userId="userId">
        <template #post-head>
          <PostNodeHead :postNode="item">
            <template #post-head-number>
              <div @click="replyAdd('No.' + item.id)">No.{{ item.id }}</div>
            </template>
          </PostNodeHead>
        </template>
      </PostNode>
    </div>
  </div>
  <div>
    <el-pagination
      layout="prev, pager, next"
      :page-size="pageRes.size"
      :page-count="Math.ceil(res.count / pageRes.size)"
      :hide-on-single-page="Math.ceil(res.count / pageRes.size) == 1"
      v-model:current-page="pageRes.page"
    ></el-pagination>
  </div>
  <el-drawer
    v-model="drawInfo.status"
    :direction="drawInfo.direction"
    :size="drawInfo.size"
  >
    <template #title>
      <span style="color: var(--theme-secondary)"> 选择你的颜文字酱！ </span>
    </template>
    <template #default>
      <el-row style="text-align: center">
        <el-col
          :span="4"
          @click="replyAdd(item)"
          v-for="(item, index) in emoji"
          :key="index"
          style="height: 50px"
        >
          <el-button type="text" style="color: var(--theme-secondary)">
            {{ item }}
          </el-button>
        </el-col>
      </el-row>
    </template>
  </el-drawer>
</template>
<script lang="ts">
import axios from "axios";
import { defineComponent, ref, reactive, watch, nextTick } from "vue";
import { useRoute } from "vue-router";
import PostNode from "../components/PostNode.vue";
import PostNodeHead from "../components/PostNodeHead.vue";
import store from "../store";
import emoji from "../assets/emoji";
import { ElMessage } from "element-plus";

export default defineComponent({
  components: {
    PostNode,
    PostNodeHead,
  },
  setup() {
    let postId = ref();
    const route = useRoute();
    postId.value = route.params.postId;
    let drawInfo = reactive({
      status: false,
      direction: "rtl",
      size: "45%",
    });
    let width = document.body.clientWidth;
    // 手机和电脑设置
    if (width > 1024) {
    } else {
      drawInfo.direction = "btt";
      drawInfo.size = "50%";
    }
    let setInputBuff = (postId: number, str: string) => {
      if (str.length > 0) {
        localStorage.setItem("postInputBuff" + String(postId), str);
      } else {
        removeInputBuff("postInputBuff" + String(postId));
      }
    };
    let removeInputBuff = (key: string) => {
      localStorage.removeItem(key);
    };
    let getInputBuff = (postId: number) => {
      let str = localStorage.getItem("postInputBuff" + String(postId));
      if (str == null) {
        return "";
      } else {
        return str;
      }
    };
    let replyInput = reactive({
      value: getInputBuff(Number(postId.value)),
      mediaUrl: [] as Array<{ id: string; url: string; thumbnailUrl: string; type?: string }>,
    });
    let replyAdd = (str: string) => {
      let input = document.getElementById("reply-input");
      let inputStart = 0;
      if (input != null) {
        inputStart = (input as any).selectionStart;
      }
      if (replyInput.value == null) {
        replyInput.value = "";
      }
      replyInput.value =
        replyInput.value.slice(0, inputStart) +
        str +
        replyInput.value.slice(inputStart);
      drawInfo.status = false;
      ElMessage({
        type: "success",
        message: "添加成功",
      });
    };
    let pageRes = reactive({
      page: 1,
      size: 20,
    });
    let res = reactive({
      list: [] as Array<{ plateId: number }>,
      count: 0,
    });
    let plateData = reactive({
      name: "",
      id: 1,
    });
    let getPlate = () => {
      let data = store.getters.getPlateData(Number(res.list[0].plateId));
      plateData.name = data.name;
      plateData.id = data.id;
    };
    pageRes.page = Number(route.params.page);
    let loadingStatus = ref(false);
    // 待滚动定位的回复 id（从路由 query ?replyId= 读，定位一次后置 null）
    let pendingReplyId = ref<string | null>(
      (route.query.replyId as string) || null
    );
    let scrollToReply = () => {
      if (pendingReplyId.value == null) {
        window.scrollTo(0, 0);
        return;
      }
      const el = document.getElementById("post-node-" + pendingReplyId.value);
      if (el) {
        // 先瞬移到顶部，再 smooth 平滑滚动到目标楼层，呈现「从顶部滚下去」的可视过程。
        // 顶部有 el-affix 固定栏遮挡，留出 80px 偏移让目标楼层完整露出。
        const y = el.getBoundingClientRect().top + window.scrollY - 80;
        window.scrollTo(0, 0);
        // 下一帧再触发 smooth，确保浏览器已记录顶部位置，滚动动画从顶开始。
        requestAnimationFrame(() => {
          window.scrollTo({ top: y, behavior: "smooth" });
        });
      }
      // 无论是否找到都清空，只定位一次
      pendingReplyId.value = null;
    };
    let getPost = (postId: number, page: number, size: number) => {
      loadingStatus.value = true;
      axios
        .get("forum/list?postId=" + postId + "&page=" + page + "&size=" + size)
        .then((response) => {
          res.list = response.data.data.list;
          res.count = response.data.data.count;
          // 查询时再兜底读一次 route.query.replyId（处理 hash 模式 query 解析延迟）
          if (pendingReplyId.value == null && route.query.replyId) {
            pendingReplyId.value = route.query.replyId as string;
          }
          // 有待定位回复则滚到该楼层，否则回顶
          nextTick(scrollToReply);
          getPlate();
          loadingStatus.value = false;
        })
        .catch((error) => {
          loadingStatus.value = false;
        });
    };
    let postingStatus = ref(false);
    let replyForumPost = (
      followId: number,
      value: string,
      mediaUrl: Array<{ id: string; url: string; thumbnailUrl: string }>
    ) => {
      postingStatus.value = true;
      axios.defaults.headers.common["Authorization"] =
        store.getters.getAuthToken;
      axios
        .post("forum/reply", {
          value: value,
          followId: Number(followId),
          replyArr: [],
          mediaUrl: JSON.stringify(mediaUrl),
        })
        .then((response) => {
          if (response.data.code === 200) {
            getPost(postId.value, pageRes.page - 1, pageRes.size);
            replyInput.value = "";
            replyInput.mediaUrl = [];
            removeInputBuff("postInputBuff" + String(postId.value));
            upload.value.clearFiles();
          } else if (response.data.code == 403) {
            alert("请领取饼干");
          } else if (response.data.code == 404) {
            alert("总得说点什么吧");
          }
          postingStatus.value = false;
        });
    };
    let getUploadInfo = (response: any, file: any) => {
      let type = file.raw.type.startsWith("video/") ? "video" : "image";
      if (response.data.success === true) {
        replyInput.mediaUrl.push({
          id: response.data.RequestId,
          url: response.data.data.url,
          thumbnailUrl: response.data.data.url,
          type: type,
        });
      } else {
        replyInput.mediaUrl.push({
          id: response.data.RequestId,
          url: response.data.images,
          thumbnailUrl: response.data.images,
          type: type,
        });
      }
    };
    let delUploadInfo = (file: any, uploadFiles: any) => {
      if (file.response !== undefined) {
        for (let i = 0; i < replyInput.mediaUrl.length; i++) {
          if (file.response.data.RequestId === replyInput.mediaUrl[i].id) {
            replyInput.mediaUrl.splice(i, 1);
          }
        }
      }
    };

    getPost(postId.value, pageRes.page - 1, pageRes.size);
    watch(pageRes, () => {
      let obj = document.getElementById("body-container") as HTMLInputElement;
      // obj.scrollTop = 0;
      getPost(postId.value, pageRes.page - 1, pageRes.size);
      updateUrl(pageRes.page);
    });
    // 路由变化（从历史发帖跳转过来、同组件复用）：重新读 postId/page/replyId 并拉数据
    watch(
      () => [route.params.postId, route.params.page],
      () => {
        postId.value = route.params.postId;
        pageRes.page = Number(route.params.page);
        pendingReplyId.value = (route.query.replyId as string) || null;
        getPost(postId.value, pageRes.page - 1, pageRes.size);
      }
    );
    let updateUrl = (page: number) => {
      var url = window.location.href;
      var arr = url.split("/");
      arr.pop();
      arr.push(String(page));
      var newUrl = arr.join("/");
      history.pushState("", "", newUrl);
    };
    let userId = ref(store.getters.getUserId);
    let authToken = store.getters.getAuthToken;
    const upload: any = ref(null);
    return {
      loadingStatus,
      upload,
      authToken,
      userId,
      res,
      replyInput,
      postId,
      replyForumPost,
      pageRes,
      replyAdd,
      emoji,
      getUploadInfo,
      delUploadInfo,
      plateData,
      drawInfo,
      setInputBuff,
      postingStatus,
    };
  },
});
</script>

<style>
/* Post页面头部样式 */
div[style*="border: 10px solid var(--bg-primary)"] {
  border: 10px solid var(--bg-header) !important;
  background-color: var(--bg-secondary);
  /* padding: 10px; */
}

/* 面包屑导航样式 */
.el-breadcrumb {
  margin-bottom: 20px;
}

.el-breadcrumb__inner {
  color: var(--text-primary);
}

/* 标题样式 */
div[style*="font-size: 20px; color: var(--theme-secondary)"] {
  font-size: 20px;
  color: var(--theme-secondary) !important;
  margin-bottom: 5px;
}

/* 输入框样式 */
.el-textarea__inner {
  background-color: var(--bg-primary) !important;
  border-color: var(--border-primary) !important;
  box-shadow: none !important;
  color: var(--text-primary) !important;
}

.el-textarea__inner:focus {
  box-shadow: 0 0 0 1px var(--theme-primary) inset !important;
}

.el-textarea__inner::placeholder {
  color: var(--text-tertiary) !important;
}

/* 按钮样式 */
.el-button--primary {
  background-color: var(--theme-primary) !important;
  border-color: var(--theme-primary) !important;
  color: var(--text-inverse) !important;
}

.el-button--default {
  background-color: var(--bg-tertiary) !important;
  border-color: var(--border-primary) !important;
  color: var(--text-primary) !important;
}

/* 上传组件样式 */
.el-upload__tip {
  color: var(--text-tertiary);
}

.el-upload-list {
  background-color: var(--bg-primary) !important;
  border: 1px solid var(--border-primary) !important;
}

.el-upload-list__item {
  background-color: var(--bg-tertiary) !important;
  color: var(--text-primary) !important;
  border: 1px solid var(--border-primary) !important;
}

/* 卡片样式 */
.el-card {
  background-color: var(--bg-tertiary) !important;
  border-color: var(--border-primary) !important;
}

.el-card__header {
  background-color: var(--bg-secondary) !important;
  border-bottom-color: var(--border-primary) !important;
  color: var(--text-primary) !important;
}

/* 标签页样式 */
.el-tabs__header {
  background-color: var(--bg-secondary);
}

.el-tabs__nav-wrap::after {
  background-color: var(--border-primary);
}

.el-tabs__item {
  color: var(--text-secondary);
}

.el-tabs__item.is-active {
  color: var(--theme-primary);
}

.el-tabs__active-bar {
  background-color: var(--theme-primary);
}

.el-tabs__content {
  background-color: var(--bg-tertiary);
}

/* 分页器样式 */
.el-pagination {
  margin-top: 20px;
  justify-content: center;
}

.el-pagination .el-pager li {
  background-color: var(--bg-tertiary) !important;
  color: var(--text-primary) !important;
  border: 1px solid var(--border-primary) !important;
}

.el-pagination .el-pager li.active {
  background-color: var(--theme-primary) !important;
  color: var(--text-inverse) !important;
}

.el-pagination button {
  background-color: var(--bg-tertiary) !important;
  color: var(--text-primary) !important;
  border: 1px solid var(--border-primary) !important;
}

/* 消息提示框样式 */
.el-message {
  background-color: var(--bg-tertiary) !important;
  border-color: var(--border-primary) !important;
  color: var(--text-primary) !important;
}

.el-message-box {
  background-color: var(--bg-tertiary) !important;
  border-color: var(--border-primary) !important;
  color: var(--text-primary) !important;
}

.el-message-box__header {
  border-bottom-color: var(--border-primary) !important;
}

.el-message-box__title {
  color: var(--text-primary) !important;
}

.el-message-box__content {
  color: var(--text-secondary) !important;
}
</style>
