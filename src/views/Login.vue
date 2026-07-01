<template>
  <div class="login-header">
    <div class="login-title">
      我的饼干
    </div>
    <div class="login-subtitle">
      看看自己说了啥
      <el-button
        @click="clearInputBuff()"
        size="small"
        type="primary"
        color="var(--theme-primary)"
      >
        清除草稿
      </el-button>
    </div>
    <el-card class="box-card">
      <template #header>
        <div class="card-header">
          <el-row>
            <el-col :span="8">
              <span>饼干信息</span>
            </el-col>
            <el-col :span="8" :offset="8" style="text-align: right">
              <el-button
                :disabled="tokenStatus"
                @click="getUserToken()"
                size="small"
              >
                领取饼干
              </el-button>
            </el-col>
          </el-row>
        </div>
      </template>
      <div class="text item">饼干名：{{ res.name }}</div>
      <div class="text item">
        <el-row>
          <el-col :span="20">
            <el-input v-model="inputToken" placeholder="Please input" />
          </el-col>
          <el-col :span="4">
            <el-button @click="changeToken(inputToken)"> 切换 </el-button>
          </el-col>
        </el-row>
      </div>
    </el-card>
    <div v-for="(item, index) in userPostList.list" :key="index">
      <br />
      <PostNode :postNode="item" :userId="res.id">
        <template #post-head>
          <div @click="gotoPost(item)">
            <PostNodeHead :postNode="item" />
          </div>
        </template>
      </PostNode>
    </div>

    <el-pagination
      layout="prev, pager, next"
      :page-size="pageRes.size"
      :page-count="Math.ceil(userPostList.count / pageRes.size)"
      :hide-on-single-page="Math.ceil(userPostList.count / pageRes.size) == 1"
      v-model:current-page="pageRes.page"
    ></el-pagination>
  </div>
</template>
<script lang="ts">
import { inject } from "vue-demi";

import axios from "axios";
import { defineComponent, ref, reactive, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useRouter } from "vue-router";
import store from "../store";
import PostNode from "../components/PostNode.vue";
import PostNodeHead from "../components/PostNodeHead.vue";

export default defineComponent({
  name: "login",
  components: {
    PostNode,
    PostNodeHead,
  },
  setup() {
    let userPostList = reactive({
      list: [] as any[],
      count: 0,
    });
    let updateCookieName: any = inject("updateCookieName");
    let tokenStatus = ref(false);
    let token = ref("");
    let res = reactive({
      id: store.getters.getUserId,
      name: store.getters.getName,
      registerTime: 0,
    });
    let pageRes = reactive({
      page: 1,
      size: 20,
    });
    token.value = store.getters.getAuthToken;
    let inputToken = ref(token.value);
    let getUserToken = () => {
      // 注册饼干（后端单体化后 user/* 与 forum/* 同域，无需切换 baseURL）
      axios.get("user/register").then((response) => {
        store.commit("setAuthToken", response.data.data.token);
        token.value = response.data.data.token;
        inputToken.value = token.value;
        getUserInfo();
        tokenStatus.value = true;
        ElMessage({
          type: "success",
          message: "饼干获取成功",
        });
      });
    };
    let getUserInfo = () => {
      // 获取用户信息（同域，无需切换 baseURL）
      axios.defaults.headers.common["Authorization"] = token.value;
      axios.get("user/get").then((response) => {
        if (response.data.code != 200) {
          // token.value = "未领取";
          // res.name = "n98";
          ElMessage({
            type: "warning",
            message: "无此饼干",
          });
        } else {
          // 后端 user/get 返回字段为大写 Name/Id（Go struct json tag），
          // 用 || 双兜底兼容大小写，避免取到 undefined 写进 localStorage。
          res.name = response.data.data.name || response.data.data.Name;
          res.id = response.data.data.id || response.data.data.Id;
          store.commit("setAuthToken", token.value);
          store.commit("setName", res.name);
          store.commit("setUserId", res.id);
          updateCookieName(res.name);
          tokenStatus.value = true;
        }
      });
    };
    let getUserPostList = (page: number, size: number) => {
      axios.defaults.headers.common["Authorization"] = token.value;
      axios
        .get("forum/userList?page=" + page + "&size=" + size)
        .then((response) => {
          if (response.data.code == 200) {
            userPostList.list = response.data.data.list;
            userPostList.count = response.data.data.count;
          } else {
            userPostList.list = [] as any;
            userPostList.count = 0 as any;
          }
        });
    };
    let changeToken = (inputToken: string) => {
      ElMessageBox.confirm("确定要更改饼干吗?", "更改饼干", {
        confirmButtonText: "OK",
        cancelButtonText: "Cancel",
        type: "warning",
      })
        .then(() => {
          token.value = inputToken;
        })
        .catch(() => {
          ElMessage({
            type: "info",
            message: "取消成功",
          });
        });
    };
    let router = useRouter();
    let gotoPost = (item: any) => {
      ElMessageBox.confirm("确定要查看原串吗?", "查看原串", {
        confirmButtonText: "OK",
        cancelButtonText: "Cancel",
        type: "warning",
      })
        .then(() => {
          ElMessage({
            type: "success",
            message: "到达原串",
          });
          // 回复：先查它所在页号，跳转并带 replyId 让详情页滚动定位到该楼层
          if (item.followId !== 0) {
            axios
              .get("forum/postPage", {
                params: { postId: item.followId, replyId: item.id, size: 20 },
              })
              .then((response) => {
                const page = response.data.data.page;
                router.push(
                  "/post/" + item.followId + "/page/" + page + "?replyId=" + item.id
                );
              })
              .catch(() => {
                // 接口失败（如该回复已被删/sage）降级跳第1页
                router.push("/post/" + item.followId + "/page/1");
              });
          } else {
            // 主帖：跳第1页顶部
            router.push("/post/" + item.id + "/page/1");
          }
        })
        .catch(() => {
          ElMessage({
            type: "info",
            message: "取消成功",
          });
        });
    };
    if (token.value == null) {
      getUserToken();
    } else {
      getUserPostList(pageRes.page - 1, pageRes.size);
      tokenStatus.value = true;
    }
    watch(token, () => {
      // 触发页面更新
      if (pageRes.page == 1) {
        getUserPostList(0, pageRes.size);
      } else {
        pageRes.page = 1;
      }
      getUserInfo();
      ElMessage({
        type: "success",
        message: "切换成功",
      });
    });
    watch(pageRes, () => {
      let obj = document.getElementById("body-container") as HTMLInputElement;
      // obj.scrollTop = 0;
      getUserPostList(pageRes.page - 1, pageRes.size);
    });
    let clearInputBuff = () => {
      console.log(localStorage);
      for (let i = 0; i < localStorage.length; i++) {
        let key = localStorage.key(i);
        let index = key?.indexOf("InputBuff");
        if (index != -1) {
          if (key != null) {
            localStorage.removeItem(key);
          }
        }
        console.log(index);
      }
    };
    return {
      gotoPost,
      pageRes,
      userPostList,
      token,
      inputToken,
      res,
      tokenStatus,
      getUserToken,
      changeToken,
      clearInputBuff,
    };
  },
});
</script>

<style>
.login-header {
  border: 10px solid var(--bg-header);
  padding: 20px;
  margin-bottom: 20px;
  background-color: var(--bg-secondary);
}

.login-title {
  font-size: 40px;
  color: var(--text-primary);
  margin-bottom: 5px;
}

.login-subtitle {
  font-size: 20px;
  color: var(--text-primary);
  margin-bottom: 5px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.box-card {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-primary);
}

.card-header {
  color: var(--text-primary);
}

.text {
  color: var(--text-primary);
  font-size: 14px;
}

.item {
  margin-bottom: 18px;
}

/* Element Plus 组件样式覆盖 */
.el-card {
  background-color: var(--bg-tertiary);
  border-color: var(--border-primary);
}

.el-card__header {
  background-color: var(--bg-secondary);
  border-bottom-color: var(--border-primary);
  color: var(--text-primary);
}

.el-input__wrapper {
  background-color: var(--bg-primary);
  border-color: var(--border-primary);
}

.el-input__inner {
  color: var(--text-primary);
}

.el-button--primary {
  background-color: var(--theme-primary);
  border-color: var(--theme-primary);
  color: var(--text-inverse);
}

.el-button--default {
  background-color: var(--bg-tertiary);
  border-color: var(--border-primary);
  color: var(--text-primary);
}

.el-pagination {
  margin-top: 20px;
  justify-content: center;
}

.el-pagination .el-pager li {
  background-color: var(--bg-tertiary);
  color: var(--text-primary);
  border: 1px solid var(--border-primary);
}

.el-pagination .el-pager li.active {
  background-color: var(--theme-primary);
  color: var(--text-inverse);
}

.el-pagination button {
  background-color: var(--bg-tertiary);
  color: var(--text-primary);
  border: 1px solid var(--border-primary);
}
</style>