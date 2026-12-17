import { useEffect } from "react";
import { Button, Col, Form, Input, InputNumber, Row, Select } from "antd";
import { api } from "../api";
import { useData } from "../store";

const CURRENCIES = ["NGN", "USD", "GBP", "EUR", "GHS", "KES", "ZAR", "CAD"];

export default function Business() {
  const { data, run } = useData();
  const [form] = Form.useForm();
  const s = data!.settings;

  useEffect(() => { form.setFieldsValue(s); }, [s, form]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Business details</h1>
          <p>Printed on every invoice you send.</p>
        </div>
      </div>
      <div className="panel panel-body" style={{ maxWidth: 860 }}>
        <Form form={form} layout="vertical" requiredMark={false} onFinish={(v) => run(() => api("PUT", "settings", v), "Business details saved")}>
          <Row gutter={16}>
            <Col xs={24} md={12}><Form.Item label="Business name" name="name"><Input size="large" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item label="Phone / WhatsApp" name="phone"><Input size="large" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item label="Email" name="email"><Input size="large" type="email" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item label="Currency" name="cur"><Select size="large" options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Form.Item></Col>
            <Col span={24}><Form.Item label="Address" name="addr"><Input.TextArea autoSize={{ minRows: 2 }} /></Form.Item></Col>
            <Col xs={12} md={6}><Form.Item label="Default tax" name="tax"><InputNumber min={0} suffix="%" style={{ width: "100%" }} /></Form.Item></Col>
            <Col xs={12} md={6}><Form.Item label="Default terms" name="terms"><InputNumber min={0} suffix="days" style={{ width: "100%" }} /></Form.Item></Col>
            <Col xs={12} md={6}><Form.Item label="Invoice prefix" name="prefix"><Input /></Form.Item></Col>
            <Col xs={12} md={6}><Form.Item label="Next number" name="next" extra="Only lower it if no invoice uses it yet."><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col>
            <Col span={24}>
              <Form.Item label="Payment instructions" name="pay" extra="Bank name, account name and number. Shown at the foot of every invoice.">
                <Input.TextArea autoSize={{ minRows: 3 }} placeholder={"GTBank · Bags by NY\n0123456789"} />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" size="large">Save details</Button>
        </Form>
      </div>
    </div>
  );
}
