<template>
  <div class="sage-header">
    <div class="sage-title">
      sage串展示
    </div>
    <div class="sage-subtitle">
      看看你做的好事
    </div>
  </div>
  <div>
    <div v-for="(item, index) in res.list" :key="index" class="plate-class">
      <PostNode :postNode="item" :userId="userId">
        <!-- <template #post-head>
          <router-link :to="'/post/' + item.id">
            <PostNodeHead :postNode="item" />
          </router-link>
        </template> -->
        <template #sage-name>
          支持sage: {{ item.sageAddUser }}
          反对sage: {{ item.sageSubUser }}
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
</template>

<script lang="ts">
import axios from "axios";
import { defineComponent, reactive, ref } from "vue";
import PostNode from "../components/PostNode.vue";
import store from "../store";

export default defineComponent({
  components: {
    PostNode,
  },
  setup() {
    let res = reactive({
      list: [],
      count: 0,
    });
    let pageRes = reactive({
      page: 1,
      size: 20,
    });
    let getList = (page: number, size: number) => {
      axios
        .get("forum/sage/list?page=" + page + "&size=" + size)
        .then((response) => {
          res.list = response.data.data.list;
          res.count = response.data.data.count;
        });
    };
    getList(0, 10);
    let userId = ref(store.getters.getUserId);
    return {
      userId,
      res,
      pageRes,
    };
  },
});
</script>

<style>
.sage-header {
  border: 10px solid var(--bg-header);
  padding: 20px;
  margin-bottom: 20px;
  background-color: var(--bg-secondary);
}

.sage-title {
  font-size: 40px;
  color: var(--text-primary);
  margin-bottom: 5px;
}

.sage-subtitle {
  font-size: 20px;
  color: var(--text-primary);
  margin-bottom: 5px;
}

.plate-class {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-primary);
  margin-bottom: 10px;
  border-radius: 4px;
}

/* 分页器样式 */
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
