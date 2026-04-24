<template>
  <el-upload
    class="video-upload"
    :action="action"
    :headers="headers"
    :accept="accept"
    :limit="limit"
    :before-upload="beforeUpload"
    :on-success="handleSuccess"
    :on-remove="handleRemove"
    :on-error="handleError"
    :on-exceed="handleExceed"
    :show-file-list="true"
  >
    <el-button type="primary" color="var(--theme-primary)">
      <el-icon><VideoCamera /></el-icon>
    </el-button>
    <template #tip>
      <div class="el-upload__tip">视频最大{{ maxSizeLabel }}。</div>
    </template>
  </el-upload>
</template>

<script lang="ts">
import { defineComponent, ref, computed } from "vue";
import { VideoCamera } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";

export default defineComponent({
  name: "VideoUpload",
  components: { VideoCamera },
  props: {
    action: { type: String, default: "" },
    headers: { type: Object, default: () => ({}) },
    maxSize: { type: Number, default: 20 },
    accept: { type: String, default: "video/mp4,video/webm,video/ogg" },
    limit: { type: Number, default: 1 },
  },
  emits: ["success", "remove"],
  setup(props, { emit }) {
    const maxSizeLabel = computed(() => props.maxSize + "MB");

    const beforeUpload = (file: File) => {
      const isValidType = props.accept.split(",").some((t) => {
        const mime = t.trim();
        return file.type === mime || file.name.endsWith(mime.split("/")[1]);
      });
      if (!isValidType) {
        ElMessage.error("不支持的视频格式，请上传 MP4/WebM/OGG");
        return false;
      }
      const isWithinSize = file.size / 1024 / 1024 <= props.maxSize;
      if (!isWithinSize) {
        ElMessage.error("视频文件不能超过 " + props.maxSize + "MB");
        return false;
      }
      return true;
    };

    const handleSuccess = (response: any, _file: any) => {
      let mediaItem: { id: string; url: string; thumbnailUrl: string; type: string };
      if (response.data && response.data.success === true) {
        mediaItem = {
          id: response.data.RequestId,
          url: response.data.data.url,
          thumbnailUrl: response.data.data.url,
          type: "video",
        };
      } else if (response.data) {
        mediaItem = {
          id: response.data.RequestId,
          url: response.data.images,
          thumbnailUrl: response.data.images,
          type: "video",
        };
      } else {
        ElMessage.error("上传响应格式异常");
        return;
      }
      emit("success", mediaItem);
    };

    const handleRemove = (_file: any) => {
      emit("remove");
    };

    const handleError = () => {
      ElMessage.error("视频上传失败，请检查网络");
    };

    const handleExceed = () => {
      ElMessage.warning("最多只能上传 " + props.limit + " 个视频");
    };

    return { maxSizeLabel, beforeUpload, handleSuccess, handleRemove, handleError, handleExceed };
  },
});
</script>

<style scoped>
.video-upload {
  display: inline-block;
}

:deep(.el-upload-list) {
  background-color: var(--bg-primary) !important;
}

:deep(.el-upload-list__item) {
  background-color: var(--bg-tertiary) !important;
  color: var(--text-primary) !important;
  border: 1px solid var(--border-primary) !important;
}

:deep(.el-upload-list__item .el-icon) {
  color: var(--theme-secondary) !important;
}

:deep(.el-progress-bar__inner) {
  background-color: var(--theme-primary) !important;
}
</style>
